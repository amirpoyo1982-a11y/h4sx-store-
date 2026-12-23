import webpush from 'web-push';
import verifyTurnstile from './review-verify-turnstile.js';
import {firebaseServices} from './admin-sessions.js';
import {ADMIN_UID,ORIGINS,stageSubmission,stageOrderSubmission,validateSubmission,MAX_EDIT_MINUTES} from '../lib/review-moderation.js';
import notifyOrderHandler from '../lib/notify-order.js';
import antiAbuseHandler from '../lib/anti-abuse.js';
import {editSession,newEditSession,editGrantId,EDIT_COOKIE} from '../lib/review-edit.js';
import {isSupabaseConfigured,createSupabaseFirestore,listPublicReviewsFromSupabase} from '../lib/supabase-firestore.js';

async function sendAdminPendingReviewPush(database,reviewId,submission){
  try{
    const pub=String(process.env.VAPID_PUBLIC_KEY||'').trim();
    const priv=String(process.env.VAPID_PRIVATE_KEY||'').trim();
    const subject=String(process.env.VAPID_SUBJECT||'mailto:admin@h4sxmy.xyz').trim();
    if(!pub||!priv||!database)return;
    const subsSnap=await database.ref('admin_order_push').once('value');
    const subs=subsSnap.val()||{};
    const entries=Object.entries(subs);
    if(!entries.length)return;
    webpush.setVapidDetails(subject,pub,priv);
    const sender=String(submission?.name||submission?.nama||'Pelanggan').replace(/[\r\n]+/g,' ').trim().slice(0,40)||'Pelanggan';
    const stars=Number(submission?.rating)||5;
    const payload=JSON.stringify({
      title:'🛡️ Ulasan Baharu Perlu Disemak!',
      body:`Daripada ${sender} (${stars}★) — tekan untuk buka bahagian Moderasi.`,
      tag:'h4sx-review-pending-'+String(reviewId||Date.now()),
      url:'/review'
    });
    const cleanup={};
    await Promise.allSettled(entries.map(async([subId,sub])=>{
      if(!sub?.endpoint||!sub?.keys?.p256dh||!sub?.keys?.auth)return;
      try{await webpush.sendNotification(sub,payload);}
      catch(err){if(err?.statusCode===404||err?.statusCode===410)cleanup[`admin_order_push/${subId}`]=null;}
    }));
    if(Object.keys(cleanup).length)await database.ref().update(cleanup);
  }catch(err){console.warn('Admin pending review push gagal:',err?.statusCode||err?.message);}
}

export function createSubmitHandler(getServices=firebaseServices,captcha=verifyTurnstile){return async function(req,res){
  if(req.query?.notifyOrder==='1')return notifyOrderHandler(req,res);
  if(req.query?.antiAbuse==='1')return antiAbuseHandler(req,res);
  if(req.query?.vapidKey==='1'){
    res.setHeader('Cache-Control','public, s-maxage=3600');
    if(req.method!=='GET')return res.status(405).json({error:'Method tidak dibenarkan.'});
    return res.status(200).json({publicKey:String(process.env.VAPID_PUBLIC_KEY||'').trim()});
  }
  if(req.query?.reviewPush==='1'){
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST')return res.status(405).json({error:'Method tidak dibenarkan.'});
    if(!ORIGINS.has(String(req.headers?.origin||'')))return res.status(403).json({error:'Origin tidak dibenarkan.'});
    const reviewId=String(req.body?.reviewId||'').trim();
    const sub=req.body?.subscription;
    if(!/^review_[A-Z0-9-]{4,40}$/.test(reviewId))return res.status(400).json({error:'ID ulasan tidak sah.'});
    if(!sub||typeof sub.endpoint!=='string'||!/^https:\/\//i.test(sub.endpoint)||!sub.keys?.p256dh||!sub.keys?.auth){
      return res.status(400).json({error:'Langganan notifikasi tidak sah.'});
    }
    try{
      const reviewStore=isSupabaseConfigured()?createSupabaseFirestore():(await getServices()).firestore;
      const subRef=reviewStore.doc('review_push_subs/'+reviewId);
      const existingSub=await subRef.get();
      if(existingSub.exists){
        const editToken=editSession(req);
        const refCode=reviewId.slice(7).toUpperCase();
        const grantSnap=editToken?await reviewStore.doc('review_edit_grants/'+editGrantId(editToken,refCode)).get():null;
        if(!grantSnap?.exists||grantSnap.data()?.reviewId!==reviewId){
          return res.status(403).json({error:'Tidak dibenarkan menukar langganan notifikasi ulasan ini.'});
        }
      }
      await subRef.set({
        reviewId,
        subscription:{endpoint:sub.endpoint,keys:{p256dh:String(sub.keys.p256dh),auth:String(sub.keys.auth)}},
        createdAt:new Date().toISOString()
      });
      return res.status(200).json({success:true});
    }catch(error){console.error('Review push subscribe failed',error?.code||error?.message);return res.status(503).json({error:'Gagal aktifkan notifikasi.'});}
  }
  const wantFresh=req.query?.fresh==='1';
  if(req.query?.publicConfig==='1'){
    res.setHeader('Cache-Control',wantFresh?'no-store':'public, s-maxage=30, stale-while-revalidate=60');
    if(req.method!=='GET')return res.status(405).json({error:'Method tidak dibenarkan.'});
    try{
      const reviewStore=isSupabaseConfigured()?createSupabaseFirestore():(await getServices()).firestore;
      const [adminSnap,announceSnap]=await Promise.all([
        reviewStore.doc('config/review_admin').get(),
        reviewStore.doc('config/announcement').get()
      ]);
      return res.status(200).json({
        success:true,
        source:isSupabaseConfigured()?'supabase':'firestore',
        reviewAdmin:adminSnap.data()||{},
        announcement:announceSnap.data()||{}
      });
    }catch(error){console.error('Public config failed',error?.code||error?.message);return res.status(503).json({error:'Gagal memuatkan tetapan.'});}
  }
  if(req.query?.publicReviews==='1'){
    res.setHeader('Cache-Control',wantFresh?'no-store':'public, s-maxage=30, stale-while-revalidate=60');
    if(req.method!=='GET')return res.status(405).json({error:'Method tidak dibenarkan.'});
    try{
      if(isSupabaseConfigured()){
        const reviews=await listPublicReviewsFromSupabase();
        return res.status(200).json({success:true,source:'supabase',reviews});
      }
      const parseTs=v=>{if(!v)return 0;if(typeof v==='number')return Number.isFinite(v)?v:0;if(typeof v==='string'){const p=Date.parse(v);return Number.isFinite(p)?p:0;}if(typeof v.toDate==='function')return v.toDate().getTime()||0;if(typeof v._seconds==='number')return v._seconds*1000;if(typeof v.seconds==='number')return v.seconds*1000;return 0;};
      const {firestore}=await getServices();
      const snap=await firestore.collection('ratings').get();
      const reviews=snap.docs.map(d=>({id:d.id,...(d.data()||{})})).filter(r=>r&&r.hidden!==true&&r.trashed!==true&&r.reportHidden!==true&&!['hidden','trash','rejected','pending'].includes(String(r.moderationStatus||'').toLowerCase())).sort((a,b)=>(parseTs(b.diciptaPada)||parseTs(b.timestamp)||parseTs(b.createdAt))-(parseTs(a.diciptaPada)||parseTs(a.timestamp)||parseTs(a.createdAt)));
      return res.status(200).json({success:true,source:'firestore',reviews});
    }catch(error){console.error('Public reviews failed',error?.code||error?.message);return res.status(503).json({error:'Gagal memuatkan ulasan.'});}
  }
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
    if(bearer){try{const token=await services.auth.verifyIdToken(bearer,true);isAdmin=token.uid===ADMIN_UID;}catch(_){isAdmin=false;}}
    const reviewStore=isSupabaseConfigured()?createSupabaseFirestore():services.firestore;
    const editToken=editSession(req)||newEditSession();
    const refCode=String(isOrderSubmit?submission.orderId:submission.code).trim().toUpperCase();
    const result=isOrderSubmit
      ?await stageOrderSubmission(reviewStore,services.database,submission,isAdmin,Date.now(),{grantId:editGrantId(editToken,refCode)})
      :await stageSubmission(reviewStore,submission,isAdmin,Date.now(),{grantId:editGrantId(editToken,refCode)});
    if(result?.status==='pending'){
      await sendAdminPendingReviewPush(services.database,result.id||result.reviewId,submission);
    }
    if(result.editExpiresAt)res.setHeader('Set-Cookie',`${EDIT_COOKIE}=${editToken}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${MAX_EDIT_MINUTES*60}`);
    return res.status(200).json(result);
  }catch(error){const code=String(error.code||'').toLowerCase();const setup=code==='sessions/setup-required';const msg=String(error.message||'');const conflict=msg.includes('Kod pengesahan')||msg.includes('sudah dihantar');const exhausted=code==='8'||code==='resource-exhausted';console.error('Review submit failed',{code:error.code||null,message:msg,details:error.details||null});return res.status(setup||exhausted?503:conflict?409:error.code?500:400).json({error:setup?'Backend belum dikonfigurasi.':exhausted?'Database review sedang hadkan permintaan atau kuota telah habis. Semak Firestore Usage dan Quotas.':error.code?'Gagal simpan ulasan. Cuba lagi.':msg});}
};}
export default createSubmitHandler();
