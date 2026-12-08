import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';
const source=await readFile(new URL('../admin.js',import.meta.url),'utf8');
const start=source.indexOf('async function resendInvite(');
const end=source.indexOf('\nfunction escapeHtml(',start);
assert.ok(start>=0&&end>start);
function harness(result={data:{ok:true,method:'recovery'},error:null}){
 const calls=[],toasts=[];let reloads=0;
 const context=vm.createContext({supabaseClient:{functions:{invoke:async(name,payload)=>{calls.push({name,payload});return result;}}},showToast:(...args)=>toasts.push(args),loadUsers:async()=>{reloads++;}});
 vm.runInContext(source.slice(start,end),context);
 return {run:context.resendInvite,calls,toasts,get reloads(){return reloads;}};
}
test('drawer email sends one request and reports recovery for an existing account',async()=>{
 const h=harness();const result=await h.run(' Example@Example.com ');
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,'admin-user');
 assert.equal(h.calls[0].payload.body.action,'resend');assert.equal(h.calls[0].payload.body.email,'example@example.com');
 assert.equal(result.method,'recovery');assert.match(h.toasts[0][0],/Password setup email sent/);assert.equal(h.reloads,1);
});
test('legacy table rows still resend the intended employee invitation',async()=>{
 const h=harness({data:{ok:true,method:'invite'},error:null});
 await h.run({dataset:{employeeId:'employee-123'},querySelector:()=>({textContent:' staff@example.com '})});
 assert.equal(h.calls[0].payload.body.employee_id,'employee-123');assert.equal(h.calls[0].payload.body.email,'staff@example.com');assert.match(h.toasts[0][0],/Invite resent/);
});
test('missing reference and rejected send cannot show success',async()=>{
 const h=harness();await assert.rejects(h.run(''),/Missing employee reference/);assert.equal(h.calls.length,0);
 const rejected=harness({data:{ok:false,error:'Email delivery failed'},error:null});await assert.rejects(rejected.run('staff@example.com'),/Email delivery failed/);assert.equal(rejected.toasts.length,0);assert.equal(rejected.reloads,0);
});
