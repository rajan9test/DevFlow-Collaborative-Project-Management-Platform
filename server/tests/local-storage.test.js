import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LocalStorageProvider } from '../src/services/storage/local-storage.provider.js';

test('local storage writes private files, reads and removes them safely',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'devflow-storage-'));
  try{
    const storage=new LocalStorageProvider(root);
    const key='task-id/file-id.pdf';
    const bytes=Buffer.from('%PDF-1.7');
    await storage.save({key,buffer:bytes});
    assert.deepEqual(await storage.getBuffer(key),bytes);
    assert.equal((await fs.stat(path.join(root,key))).mode & 0o777,0o600);
    assert.equal(await storage.delete(key),true);
    assert.equal(await storage.delete(key),false);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('local storage rejects traversal and symlink escapes',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'devflow-storage-'));
  const outside=await fs.mkdtemp(path.join(os.tmpdir(),'devflow-outside-'));
  try{
    const storage=new LocalStorageProvider(root);
    assert.throws(()=>storage.resolveSafePath('../outside.txt'),e=>e.statusCode===400);
    await fs.symlink(outside,path.join(root,'task-id'),'dir');
    await assert.rejects(()=>storage.save({key:'task-id/escape.txt',buffer:Buffer.from('x')}),e=>e.statusCode===403);
  }finally{
    await fs.rm(root,{recursive:true,force:true});
    await fs.rm(outside,{recursive:true,force:true});
  }
});
