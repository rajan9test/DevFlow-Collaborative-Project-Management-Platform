import test from 'node:test';
import assert from 'node:assert/strict';
import { createComment, listComments, editComment, deleteComment } from '../src/services/comment.service.js';

const id = {
  orgA:'11111111-1111-4111-8111-111111111111', orgB:'22222222-2222-4222-8222-222222222222',
  projectA:'33333333-3333-4333-8333-333333333333', projectB:'44444444-4444-4444-8444-444444444444',
  taskA:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', taskB:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  deletedTask:'cccccccc-cccc-4ccc-8ccc-cccccccccccc', member:'55555555-5555-4555-8555-555555555555',
  other:'66666666-6666-4666-8666-666666666666', admin:'88888888-8888-4888-8888-888888888888',
};
function makeDb() {
  const state = {
    tasks:[
      {id:id.taskA,projectId:id.projectA,deletedAt:null},
      {id:id.taskB,projectId:id.projectB,deletedAt:null},
      {id:id.deletedTask,projectId:id.projectA,deletedAt:new Date()},
    ],
    projects:[{id:id.projectA,organizationId:id.orgA},{id:id.projectB,organizationId:id.orgB}],
    memberships:[
      {userId:id.member,organizationId:id.orgA,role:'MEMBER'},
      {userId:id.other,organizationId:id.orgB,role:'MEMBER'},
      {userId:id.admin,organizationId:id.orgA,role:'ADMIN'},
    ],
    comments:[],
  };
  const tx = {
    task:{findFirst:async ({where})=>{
      const task=state.tasks.find(x=>x.id===where.id && x.deletedAt===null && (!where.projectId || x.projectId===where.projectId));
      if(!task)return null;
      const project=state.projects.find(x=>x.id===task.projectId);
      return {id:task.id,projectId:task.projectId,project:{organizationId:project.organizationId}};
    }},
    membership:{findUnique:async ({where})=>{
      const key=where.userId_organizationId;
      return state.memberships.find(x=>x.userId===key.userId && x.organizationId===key.organizationId) || null;
    }},
    comment:{
      create:async ({data})=>{
        const row={id:'comment-'+(state.comments.length+1),...data,editedAt:null,deletedAt:null,deletedById:null,
          createdAt:new Date(Date.UTC(2026,11,10,12,0,state.comments.length)),updatedAt:new Date(),author:{id:data.authorId,name:'Member'}};
        state.comments.push(row);return row;
      },
      findMany:async ({where,skip,take})=>state.comments.filter(x=>x.taskId===where.taskId)
        .sort((a,b)=>b.createdAt-a.createdAt || b.id.localeCompare(a.id)).slice(skip,skip+take),
      count:async ({where})=>state.comments.filter(x=>x.taskId===where.taskId).length,
      findFirst:async ({where})=>{
        const row=state.comments.find(x=>x.id===where.id && x.deletedAt===null);if(!row)return null;
        const task=state.tasks.find(x=>x.id===row.taskId);
        if(where.task?.is?.deletedAt===null && (!task || task.deletedAt!==null))return null;
        const project=state.projects.find(x=>x.id===task.projectId);
        return {...row,task:{id:task.id,deletedAt:task.deletedAt,project:{organizationId:project.organizationId}}};
      },
      updateMany:async ({where,data})=>{
        const row=state.comments.find(x=>x.id===where.id && x.deletedAt===null);if(!row)return {count:0};
        const task=state.tasks.find(x=>x.id===row.taskId);
        if(where.task?.is?.deletedAt===null && (!task || task.deletedAt!==null))return {count:0};
        Object.assign(row,data);return {count:1};
      },
      findUnique:async ({where})=>state.comments.find(x=>x.id===where.id) || null,
    },
  };
  return {state,$transaction:async fn=>fn(tx)};
}

test('members can create and list task comments with deterministic pagination',async()=>{
  const db=makeDb();
  await createComment({taskId:id.taskA,actorId:id.member,content:'first'},db);
  await createComment({taskId:id.taskA,actorId:id.member,content:'second'},db);
  await createComment({taskId:id.taskB,actorId:id.other,content:'other tenant'},db);
  const page=await listComments({taskId:id.taskA,actorId:id.member,skip:0,take:1},db);
  assert.equal(page.total,2);assert.equal(page.items.length,1);assert.equal(page.items[0].content,'second');
});

test('tenant authorization is derived from task relations, not caller-supplied organization scope',async()=>{
  const db=makeDb();
  await assert.rejects(()=>createComment({taskId:id.taskA,actorId:id.other,content:'no'},db),
    e=>e.statusCode===403 && e.code==='TENANT_FORBIDDEN');
  await assert.rejects(()=>createComment({taskId:id.taskA,projectId:id.projectB,actorId:id.member,content:'no'},db),
    e=>e.statusCode===404 && e.code==='TASK_NOT_FOUND');
  assert.equal(db.state.comments.length,0);
});

test('soft-deleted tasks reject comment creation and listing',async()=>{
  const db=makeDb();
  await assert.rejects(()=>createComment({taskId:id.deletedTask,actorId:id.member,content:'no'},db),
    e=>e.statusCode===404 && e.code==='TASK_NOT_FOUND');
  await assert.rejects(()=>listComments({taskId:id.deletedTask,actorId:id.member,skip:0,take:10},db),
    e=>e.statusCode===404 && e.code==='TASK_NOT_FOUND');
});

test('authors can edit, admins can moderate, and soft-deleted comments become redacted tombstones',async()=>{
  const db=makeDb();
  const created=await createComment({taskId:id.taskA,actorId:id.member,content:'original'},db);
  await assert.rejects(()=>editComment({commentId:created.id,actorId:id.admin,content:'not author'},db),
    e=>e.statusCode===403 && e.code==='FORBIDDEN');
  const edited=await editComment({commentId:created.id,actorId:id.member,content:'edited'},db);
  assert.equal(edited.content,'edited');
  const deleted=await deleteComment({commentId:created.id,actorId:id.admin},db);
  assert.equal(deleted.deletedById,id.admin);
  const history=await listComments({taskId:id.taskA,actorId:id.member,skip:0,take:10},db);
  assert.equal(history.items[0].content,null);
  assert.equal(db.state.comments[0].content,'edited');
});

test('non-members cannot edit or delete comments and unauthenticated calls fail closed',async()=>{
  const db=makeDb();
  const created=await createComment({taskId:id.taskA,actorId:id.member,content:'private'},db);
  await assert.rejects(()=>editComment({commentId:created.id,actorId:id.other,content:'no'},db),
    e=>e.statusCode===403 && e.code==='TENANT_FORBIDDEN');
  await assert.rejects(()=>deleteComment({commentId:created.id,actorId:id.other},db),
    e=>e.statusCode===403 && e.code==='TENANT_FORBIDDEN');
  await assert.rejects(()=>createComment({taskId:id.taskA,actorId:'',content:'no'},db),
    e=>e.statusCode===401 && e.code==='UNAUTHENTICATED');
});
