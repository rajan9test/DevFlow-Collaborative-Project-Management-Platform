import test from 'node:test';
import assert from 'node:assert/strict';
import { createAttachmentService } from '../src/services/attachment.service.js';

const ids = {
  orgA:'11111111-1111-4111-8111-111111111111', orgB:'22222222-2222-4222-8222-222222222222',
  taskA:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', taskB:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userA:'55555555-5555-4555-8555-555555555555', userB:'66666666-6666-4666-8666-666666666666', userC:'99999999-9999-4999-8999-999999999999',
  admin:'77777777-7777-4777-8777-777777777777',
};
const jpeg = Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46]);

function fixture({ dbCreateFails = false } = {}) {
  const items = new Map();
  const files = new Map();
  let next = 1;
  const taskRows = new Map([
    [ids.taskA,{id:ids.taskA,deletedAt:null,project:{id:'project-a',organizationId:ids.orgA}}],
    [ids.taskB,{id:ids.taskB,deletedAt:null,project:{id:'project-b',organizationId:ids.orgB}}],
  ]);
  const memberships = new Map([
    [ids.userA+':'+ids.orgA,{userId:ids.userA,organizationId:ids.orgA,role:'MEMBER'}],
    [ids.userB+':'+ids.orgB,{userId:ids.userB,organizationId:ids.orgB,role:'MEMBER'}],
    [ids.userC+':'+ids.orgA,{userId:ids.userC,organizationId:ids.orgA,role:'MEMBER'}],
    [ids.admin+':'+ids.orgA,{userId:ids.admin,organizationId:ids.orgA,role:'ADMIN'}],
  ]);
  const db = {
    organization:{findUnique:async({where})=>[ids.orgA,ids.orgB].includes(where.id)?{id:where.id}:null},
    task:{findFirst:async({where})=>taskRows.get(where.id)||null},
    membership:{findUnique:async({where})=>{
      const key=where.userId_organizationId;
      return memberships.get(key.userId+':'+key.organizationId)||null;
    }},
    attachment:{
      create:async({data})=>{
        if(dbCreateFails) throw new Error('database unavailable');
        const row={id:'attachment-'+next++,...data,createdAt:new Date()};
        items.set(row.id,row);return row;
      },
      findMany:async({where})=>[...items.values()].filter(x=>x.taskId===where.taskId),
      findUnique:async({where,include})=>{
        const row=items.get(where.id);if(!row)return null;
        const task=taskRows.get(row.taskId);
        return {...row,task:task?{id:task.id,deletedAt:task.deletedAt,project:task.project}:null};
      },
      delete:async({where})=>{
        const row=items.get(where.id);if(!row)throw new Error('not found');
        items.delete(where.id);return row;
      },
    },
  };
  const storage={
    save:async({key,buffer})=>{files.set(key,Buffer.from(buffer));return {key};},
    getBuffer:async(key)=>{if(!files.has(key)){const e=new Error('missing');e.statusCode=404;throw e;}return Buffer.from(files.get(key));},
    delete:async(key)=>files.delete(key),
  };
  return {db,storage,items,files,service:createAttachmentService({db,storage,maxFileSizeBytes:1024})};
}

test('uploads use task-derived organization scope and unpredictable server filenames',async()=>{
  const f=fixture();
  const item=await f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'avatar.jpg'}});
  assert.equal(item.taskId,ids.taskA);
  assert.equal(item.originalName,'avatar.jpg');
  assert.notEqual(item.filename,'avatar.jpg');
  assert.match(item.filename,/^[0-9a-f-]{36}\.jpg$/);
  assert.equal(f.items.size,1);
  assert.equal(f.files.size,1);
});

test('cross-tenant users cannot upload or list task attachments',async()=>{
  const f=fixture();
  await assert.rejects(()=>f.service.upload({taskId:ids.taskA,userId:ids.userB,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'avatar.jpg'}}),
    e=>e.statusCode===403 && e.code==='TENANT_FORBIDDEN');
  await assert.rejects(()=>f.service.listTaskAttachments({taskId:ids.taskA,userId:ids.userB}),
    e=>e.statusCode===403 && e.code==='TENANT_FORBIDDEN');
  assert.equal(f.items.size,0);
});

test('rejects unsafe filenames, unsupported MIME types, signature mismatches and oversized files',async()=>{
  const f=fixture();
  await assert.rejects(()=>f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'../../secret.jpg'}}),e=>e.statusCode===400);
  await assert.rejects(()=>f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:jpeg,mimeType:'application/x-msdownload',originalFilename:'payload.exe'}}),e=>e.statusCode===415);
  await assert.rejects(()=>f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:Buffer.from('not a jpeg'),mimeType:'image/jpeg',originalFilename:'fake.jpg'}}),e=>e.code==='ATTACHMENT_SIGNATURE_MISMATCH');
  await assert.rejects(()=>f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:Buffer.concat([jpeg,Buffer.alloc(2048)]),mimeType:'image/jpeg',originalFilename:'large.jpg'}}),e=>e.statusCode===413);
  assert.equal(f.items.size,0);
});

test('downloads are tenant-scoped and return original bytes',async()=>{
  const f=fixture();
  const item=await f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'avatar.jpg'}});
  const file=await f.service.getAttachmentForDownload({attachmentId:item.id,userId:ids.userA});
  assert.deepEqual(file.buffer,jpeg);
  assert.equal(file.filename,'avatar.jpg');
  await assert.rejects(()=>f.service.getAttachmentForDownload({attachmentId:item.id,userId:ids.userB}),
    e=>e.statusCode===403 && e.code==='TENANT_FORBIDDEN');
});

test('only uploader or organization admin can delete and missing files do not block metadata cleanup',async()=>{
  const f=fixture();
  const item=await f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'avatar.jpg'}});
  await assert.rejects(()=>f.service.deleteAttachment({attachmentId:item.id,userId:ids.userC}),e=>e.statusCode===403);
  const removed=await f.service.deleteAttachment({attachmentId:item.id,userId:ids.admin});
  assert.equal(removed.fileRemoved,true);
  assert.equal(f.items.size,0);
  assert.equal(f.files.size,0);
  const second=fixture();
  const own=await second.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'avatar.jpg'}});
  const uploaderDelete=await second.service.deleteAttachment({attachmentId:own.id,userId:ids.userA});
  assert.equal(uploaderDelete.fileRemoved,true);
});

test('cleans up stored bytes if database metadata creation fails',async()=>{
  const f=fixture({dbCreateFails:true});
  await assert.rejects(()=>f.service.upload({taskId:ids.taskA,userId:ids.userA,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'avatar.jpg'}}),/database unavailable/);
  assert.equal(f.files.size,0);
});


test('organization-level uploads work without a task and remain membership-scoped',async()=>{
  const f=fixture();
  const item=await f.service.upload({organizationId:ids.orgA,userId:ids.userA,file:{buffer:jpeg,mimeType:'image/jpeg',originalFilename:'org-file.jpg'}});
  assert.equal(item.organizationId,ids.orgA);
  assert.equal(item.taskId,null);
  const listed=await f.service.listOrganizationAttachments({organizationId:ids.orgA,userId:ids.userA});
  assert.equal(listed.length,1);
  assert.equal(listed[0].id,item.id);
  await assert.rejects(()=>f.service.listOrganizationAttachments({organizationId:ids.orgA,userId:ids.userB}),
    e=>e.statusCode===403 && e.code==='TENANT_FORBIDDEN');
  const downloaded=await f.service.getAttachmentForDownload({attachmentId:item.id,userId:ids.userA});
  assert.deepEqual(downloaded.buffer,jpeg);
});
