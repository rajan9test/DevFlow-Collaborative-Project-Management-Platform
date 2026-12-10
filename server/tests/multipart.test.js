import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { parseMultipartUpload } from '../src/utils/multipart.js';

function request(body, boundary) {
  const stream = Readable.from([body]);
  stream.headers = { 'content-type': `multipart/form-data; boundary=${boundary}` };
  return stream;
}
function multipart(boundary, parts) {
  const chunks=[];
  for(const part of parts){
    if(part.file){
      chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${part.filename}"\r\nContent-Type: ${part.mimeType}\r\n\r\n`));
      chunks.push(Buffer.from(part.content));
      chunks.push(Buffer.from('\r\n'));
    } else {
      chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"\r\n\r\n${part.value}\r\n`));
    }
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}

test('multipart parser extracts one bounded file and simple fields',async()=>{
  const boundary='devflow-test-boundary';
  const body=multipart(boundary,[
    {name:'description',value:'spec'},
    {file:true,filename:'doc.pdf',mimeType:'application/pdf',content:Buffer.from('%PDF-1.4')},
  ]);
  const result=await parseMultipartUpload(request(body,boundary),1024);
  assert.equal(result.fields.description,'spec');
  assert.equal(result.file.originalFilename,'doc.pdf');
  assert.equal(result.file.mimeType,'application/pdf');
  assert.equal(result.file.buffer.toString(),' %PDF-1.4'.trim());
});

test('multipart parser rejects missing files, multiple files and oversized files',async()=>{
  const boundary='devflow-test-boundary';
  await assert.rejects(()=>parseMultipartUpload(request(multipart(boundary,[{name:'x',value:'y'}]),boundary),1024),e=>e.statusCode===400);
  await assert.rejects(()=>parseMultipartUpload(request(multipart(boundary,[
    {file:true,filename:'a.txt',mimeType:'text/plain',content:'a'},
    {file:true,filename:'b.txt',mimeType:'text/plain',content:'b'},
  ]),boundary),1024),e=>e.statusCode===400);
  await assert.rejects(()=>parseMultipartUpload(request(multipart(boundary,[
    {file:true,filename:'large.txt',mimeType:'text/plain',content:'x'.repeat(2048)},
  ]),boundary),100),e=>e.statusCode===413);
});

test('multipart parser rejects non-multipart content types',async()=>{
  const stream=Readable.from(['{}']);
  stream.headers={'content-type':'application/json'};
  await assert.rejects(()=>parseMultipartUpload(stream,1024),e=>e.statusCode===400);
});
