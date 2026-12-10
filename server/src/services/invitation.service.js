import {createHash,randomBytes} from 'node:crypto';
const hash=t=>createHash('sha256').update(t).digest('hex');
function error(message,statusCode,code){const e=new Error(message);e.statusCode=statusCode;e.code=code;return e;}
function primaryOrigin(rawUrl) {
  const first = String(rawUrl || 'http://localhost:5173').split(',')[0].trim();
  return first || 'http://localhost:5173';
}
export function createInvitationService({db,now=()=>new Date(),getClientUrl=()=>process.env.CLIENT_URL||'http://localhost:5173'}){
 async function createForUser(userId,organizationId,rawEmail){
  const email=rawEmail.trim().toLowerCase();
  const member=await db.membership.findUnique({where:{userId_organizationId:{userId,organizationId}},select:{role:true}});
  if(!member)throw error('You do not have access to this organization',403,'FORBIDDEN');
  if(!['OWNER','ADMIN'].includes(member.role))throw error('Only organization owners and admins can invite teammates',403,'FORBIDDEN');
  const existing=await db.user.findUnique({where:{email},select:{id:true}});
  if(existing&&await db.membership.findUnique({where:{userId_organizationId:{userId:existing.id,organizationId}},select:{id:true}}))throw error('This person is already a member',409,'ALREADY_MEMBER');
  const time=now();
  if(await db.invitation.findFirst({where:{organizationId,email,acceptedAt:null,expiresAt:{gt:time}},select:{id:true}}))throw error('An active invitation already exists for this email',409,'INVITATION_EXISTS');
  const token=randomBytes(32).toString('hex');
  const invite=await db.invitation.create({data:{organizationId,invitedById:userId,email,tokenHash:hash(token),expiresAt:new Date(time.getTime()+7*86400000)},select:{id:true,email:true,expiresAt:true,organization:{select:{name:true}}}});
  const url=new URL('/invitations/accept',primaryOrigin(getClientUrl()));url.searchParams.set('token',token);
  return {id:invite.id,email:invite.email,organizationName:invite.organization.name,expiresAt:invite.expiresAt,inviteUrl:url.toString()};
 }
 async function acceptForUser(userId,userEmail,token){
  return db.$transaction(async tx=>{
   const invite=await tx.invitation.findUnique({where:{tokenHash:hash(token)},select:{id:true,email:true,organizationId:true,acceptedAt:true,expiresAt:true,organization:{select:{id:true,name:true,slug:true}}}});
   const time=now();
   if(!invite||invite.acceptedAt||invite.expiresAt<=time)throw error('This invitation is invalid or has expired',400,'INVITATION_INVALID');
   if(invite.email.toLowerCase()!==userEmail.toLowerCase())throw error('Sign in with the invited email address',403,'INVITATION_EMAIL_MISMATCH');
   const claimed=await tx.invitation.updateMany({where:{id:invite.id,acceptedAt:null,expiresAt:{gt:time}},data:{acceptedAt:time}});
   if(claimed.count!==1)throw error('This invitation is invalid or has expired',400,'INVITATION_INVALID');
   await tx.membership.upsert({where:{userId_organizationId:{userId,organizationId:invite.organizationId}},create:{userId,organizationId:invite.organizationId},update:{}});
   return invite.organization;
  });
 }
 return {createForUser,acceptForUser};
}
