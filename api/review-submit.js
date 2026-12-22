import verifyTurnstile from './review-verify-turnstile.js';
import {firebaseServices} from './admin-sessions.js';
import {ADMIN_UID,ORIGINS,stageSubmission,stageOrderSubmission,validateSubmission,MAX_EDIT_MINUTES} from '../lib/review-moderation.js';
import notifyOrderHandler from '../lib/notify-order.js';
import antiAbuseHandler from '../lib/anti-abuse.js';
import {editSession,newEditSession,editGrantId,EDIT_COOKIE} from '../lib/review-edit.js';
export function createSubmitHandler(getServices=firebaseServices,captcha=verifyTurnstile){return async function(req,res){
  if(req.query?.notifyOrder==='1')return notifyOrderHandler(req,res);
  if(req.query?.antiAbuse==='1')return antiAbuseHandler(req,res);
  res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({error:'Method tidak dibenarkan.'});
  if(!ORIGINS.has(String(req.headers?.origin||'')))return res.status(403).json({error:'Origin tidak dibenarkan.'});
  if(Number(req.headers?.['content-length']||0)>850000)return res.status(413).json({error:'Gambar terlalu besar.'});
  try{
    const submission=req.body?.submission;
    const isOrderSubmit=Boolean(submission?.orderId);
    if(isOrderSubmit){
      validateSubmission({code:submission.orderId,review:submission.review,official:submission.official},true);
    }else{
      validateSubmission(submission,true);
    }
    let captchaResult,captchaCode=200;const recorder={setHeader(){},status(code){captchaCode=code;return this;},json(data){captchaResult=data;return this;}};
    await captcha({...req,headers:{...req.headers,'content-length':'0'},body:{token:req.body?.token,action:'review_submit'}},recorder);
    if(!captchaResult?.success)return res.status(captchaCode).json({error:captchaResult?.error||'Pengesahan keselamatan gagal.'});
    const services=await getServices();let isAdmin=false;
    const bearer=String(req.headers?.authorization||'').match(/^Bearer (\S+)$/)?.[1];
    if(bearer){const token=await services.auth.verifyIdToken(bearer,true);isAdmin=token.uid===ADMIN_UID;}
    const editToken=editSession(req)||newEditSession();
    const refCode=String(isOrderSubmit?submission.orderId:submission.code).trim().toUpperCase();
    const result=isOrderSubmit
      ?await stageOrderSubmission(services.firestore,services.database,submission,isAdmin,Date.now(),{grantId:editGrantId(editToken,refCode)})
      :await stageSubmission(services.firestore,submission,isAdmin,Date.now(),{grantId:editGrantId(editToken,refCode)});
    if(result.editExpiresAt)res.setHeader('Set-Cookie',`${EDIT_COOKIE}=${editToken}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${MAX_EDIT_MINUTES*60}`);
    return res.status(200).json(result);
  }catch(error){const code=String(error.code||'').toLowerCase();const setup=code==='sessions/setup-required';const msg=String(error.message||'');const conflict=msg.includes('Kod pengesahan')||msg.includes('sudah dihantar');const exhausted=code==='8'||code==='resource-exhausted';console.error('Review submit failed',{code:error.code||null,message:msg,details:error.details||null});return res.status(setup||exhausted?503:conflict?409:error.code?500:400).json({error:setup?'Backend belum dikonfigurasi.':exhausted?'Database review sedang hadkan permintaan atau kuota telah habis. Semak Firestore Usage dan Quotas.':error.code?'Gagal simpan ulasan. Cuba lagi.':msg});}
};}
export default createSubmitHandler();
