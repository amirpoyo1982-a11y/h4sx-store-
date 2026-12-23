import webpush from 'web-push';
import {firebaseServices} from './admin-sessions.js';
import {ADMIN_UID,ORIGINS,decideSubmission,queuePreview,editReviewFeedback,editMinutes,MAX_EDIT_MINUTES} from '../lib/review-moderation.js';
import {setReportControl} from '../lib/review-reports.js';
import {listReviewHistory} from '../lib/review-history.js';
import {reactivateCustomerEdit} from '../lib/review-edit.js';
import {listReviewNameCensors,setReviewNameCensor} from '../lib/review-name-censor.js';
import {isSupabaseConfigured,createSupabaseFirestore,migrateReviewsFromFirestoreToSupabase} from '../lib/supabase-firestore.js';

async function sendReviewStatusPush(reviewStore,reviewId,resultStatus,reason=''){
  try{
    if(!['published','rejected'].includes(resultStatus))return;
    const pub=String(process.env.VAPID_PUBLIC_KEY||'').trim();
    const priv=String(process.env.VAPID_PRIVATE_KEY||'').trim();
    const subject=String(process.env.VAPID_SUBJECT||'mailto:admin@h4sxmy.xyz').trim();
    if(!pub||!priv)return;
    const subRef=reviewStore.doc('review_push_subs/'+reviewId);
    const subSnap=await subRef.get();
    const sub=subSnap.data()?.subscription;
    if(!sub?.endpoint||!sub?.keys?.p256dh||!sub?.keys?.auth)return;
    webpush.setVapidDetails(subject,pub,priv);
    const cleanReason=String(reason||'').replace(/[\r\n]+/g,' ').trim().slice(0,180);
    const payload=resultStatus==='published'
      ?{
        title:'✅ Ulasan Anda Diluluskan!',
        body:'Terima kasih! Ulasan anda di H4SX STORE telah diluluskan dan kini dipaparkan.',
        tag:'h4sx-review-status-'+reviewId,
        url:'/review'
      }
      :{
        title:'❌ Ulasan Anda Ditolak',
        body:cleanReason?`Sebab: ${cleanReason}`:'Sila semak semula ulasan anda atau hubungi admin H4SX STORE.',
        tag:'h4sx-review-status-'+reviewId,
        url:'/review'
      };
    await webpush.sendNotification(sub,JSON.stringify(payload));
  }catch(err){
    if(err?.statusCode===404||err?.statusCode===410){
      try{await reviewStore.doc('review_push_subs/'+reviewId).delete();}catch(_){}
    }else{
      console.warn('Review status push gagal:',err?.statusCode||err?.message);
    }
  }
}

export function createModerationHandler(getServices=firebaseServices){return async function(req,res){
  res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({error:'Method tidak dibenarkan.'});
  if(!ORIGINS.has(String(req.headers?.origin||'')))return res.status(403).json({error:'Origin tidak dibenarkan.'});
  const bearer=String(req.headers?.authorization||'').match(/^Bearer (\S+)$/)?.[1];if(!bearer)return res.status(401).json({error:'Login admin diperlukan.'});
  try{const {auth,firestore,database}=await getServices();const token=await auth.verifyIdToken(bearer,true);if(token.uid!==ADMIN_UID)return res.status(403).json({error:'Admin sahaja.'});
    const {action,id}=req.body||{};
    if(action==='migrate-to-supabase'){
      if(!isSupabaseConfigured())return res.status(503).json({error:'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum ditetapkan dalam Vercel.'});
      const result=await migrateReviewsFromFirestoreToSupabase(firestore);
      return res.status(200).json(result);
    }
    const reviewStore=isSupabaseConfigured()?createSupabaseFirestore():firestore;
    const ALLOWED_COLS=new Set(['ratings','config','review_reports','admin_audit','review_codes','review_pending','review_votes']);
    const reviveSentinels=val=>{
      if(val===null||val===undefined)return val;
      if(Array.isArray(val))return val.map(reviveSentinels);
      if(typeof val==='object'){
        if(val.__h4sx_now__===true)return new Date().toISOString();
        if(val.__h4sx_delete__===true)return {__h4sx_delete__:true};
        const out={};
        for(const [k,v] of Object.entries(val))out[k]=reviveSentinels(v);
        return out;
      }
      return val;
    };
    const isSafeDocId=v=>/^[A-Za-z0-9._-]{1,160}$/.test(String(v||''));
    if(action==='collection-list'){
      const col=String(req.body?.collection||'').trim();
      if(!ALLOWED_COLS.has(col))return res.status(400).json({error:'Koleksi tidak dibenarkan.'});
      const snap=await reviewStore.collection(col).get();
      return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',docs:snap.docs.map(d=>({id:d.id,data:d.data()||{}}))});
    }
    if(action==='doc-set'){
      const col=String(req.body?.collection||'').trim(),docId=String(id||req.body?.docId||'').trim();
      if(!ALLOWED_COLS.has(col)||!isSafeDocId(docId))return res.status(400).json({error:'Sasaran dokumen tidak sah.'});
      const data=reviveSentinels(req.body?.data||{});
      await reviewStore.doc(`${col}/${docId}`).set(data,req.body?.merge?{merge:true}:undefined);
      return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',id:docId});
    }
    if(action==='doc-update'){
      const col=String(req.body?.collection||'').trim(),docId=String(id||req.body?.docId||'').trim();
      if(!ALLOWED_COLS.has(col)||!isSafeDocId(docId))return res.status(400).json({error:'Sasaran dokumen tidak sah.'});
      const patch=reviveSentinels(req.body?.patch||{});
      await reviewStore.doc(`${col}/${docId}`).update(patch);
      return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',id:docId});
    }
    if(action==='doc-delete'){
      const col=String(req.body?.collection||'').trim(),docId=String(id||req.body?.docId||'').trim();
      if(!ALLOWED_COLS.has(col)||!isSafeDocId(docId))return res.status(400).json({error:'Sasaran dokumen tidak sah.'});
      await reviewStore.doc(`${col}/${docId}`).delete();
      return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',id:docId});
    }
    if(action==='codes-list'){
      const [codesSnap,ratingsSnap,pendingSnap]=await Promise.all([
        reviewStore.collection('review_codes').get(),
        reviewStore.collection('ratings').get(),
        reviewStore.collection('review_pending').get()
      ]);
      const usedIds=new Set();
      for(const d of ratingsSnap.docs){if(String(d.id).startsWith('review_'))usedIds.add(String(d.id).slice(7).toUpperCase());}
      for(const d of pendingSnap.docs){if(String(d.id).startsWith('review_'))usedIds.add(String(d.id).slice(7).toUpperCase());}
      const codes=codesSnap.docs
        .map(d=>({id:d.id,data:d.data()||{}}))
        .filter(c=>!usedIds.has(String(c.id).toUpperCase()))
        .sort((a,b)=>a.id.localeCompare(b.id));
      return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',codes,usedIds:[...usedIds]});
    }
    if(action==='codes-generate'){
      const prefix=String(req.body?.prefix||'H4SX').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12)||'H4SX';
      const count=Math.max(1,Math.min(200,Number(req.body?.count)||1));
      const expiryDays=Math.max(0,Math.min(3650,Number(req.body?.expiryDays)||0));
      const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const randPart=(len=6)=>{let s='';for(let i=0;i<len;i++)s+=chars[Math.floor(Math.random()*chars.length)];return s;};
      const made=[];
      const nowIso=new Date().toISOString();
      const expiresIso=expiryDays>0?new Date(Date.now()+expiryDays*86400000).toISOString():null;
      for(let i=0;i<count;i++){
        let code=null;
        for(let attempt=0;attempt<60;attempt++){
          const candidate=`${prefix}-${randPart(6)}`;
          if(made.includes(candidate))continue;
          const [codeSnap,ratingSnap,pendingSnap]=await Promise.all([
            reviewStore.doc('review_codes/'+candidate).get(),
            reviewStore.doc('ratings/review_'+candidate).get(),
            reviewStore.doc('review_pending/review_'+candidate).get()
          ]);
          if(!codeSnap.exists&&!ratingSnap.exists&&!pendingSnap.exists){code=candidate;break;}
        }
        if(!code)return res.status(409).json({error:'Tak dapat jana kod unik. Cuba lagi.'});
        const payload={kod:code,diciptaPada:nowIso,diciptaOleh:token.uid};
        if(expiresIso)payload.expiresAt=expiresIso;
        await reviewStore.doc('review_codes/'+code).set(payload);
        made.push({id:code,data:payload});
      }
      return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',codes:made,count:made.length});
    }
    if(action==='codes-delete'){
      const list=Array.isArray(req.body?.codes)?req.body.codes.map(c=>String(c||'').trim().toUpperCase()).filter(c=>/^[A-Z0-9-]{4,40}$/.test(c)):[];
      if(!list.length)return res.status(200).json({success:true,removed:0});
      await Promise.all(list.slice(0,200).map(code=>reviewStore.doc('review_codes/'+code).delete()));
      return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',removed:Math.min(list.length,200)});
    }
    if(action==='history')return res.status(200).json(await listReviewHistory(reviewStore,req.body.cursor));
    if(action==='reactivateEdit')return res.status(200).json(await reactivateCustomerEdit(reviewStore,String(id||''),req.body.minutes));
    if(action==='editFeedback')return res.status(200).json(await editReviewFeedback(reviewStore,String(id||''),req.body.patch));
    if(action==='setNameCensor')return res.status(200).json(await setReviewNameCensor(reviewStore,database,String(id||''),req.body.enabled));
    if(['restoreReported','reportsEnable','reportsDisable','reportTestEnable','reportTestDisable'].includes(action))return res.status(200).json(await setReportControl(reviewStore,String(id||''),action));
    if(action==='list'){const [snapshots,config,nameCensors]=await Promise.all([Promise.all(['pending','rejected','trash'].map(status=>reviewStore.collection('review_pending').where('status','==',status).limit(100).get())),reviewStore.doc('config/review_moderation').get(),listReviewNameCensors(database)]);return res.status(200).json({success:true,storage:isSupabaseConfigured()?'supabase':'firestore',records:snapshots.flatMap(snapshot=>snapshot.docs.map(queuePreview)),nameCensors,enabled:config.data()?.enabled!==false,editMinutes:editMinutes(config.data()?.editMinutes),cronConfigured:(process.env.REVIEW_CRON_SECRET||'').length>=32});}
    if(action==='configure'){
      const patch={};
      if(Object.hasOwn(req.body,'enabled')){if(typeof req.body.enabled!=='boolean')throw Error('Tetapan moderasi tidak sah.');patch.enabled=req.body.enabled;patch.waitMinutes=30;}
      if(Object.hasOwn(req.body,'editMinutes')){if(!Number.isInteger(req.body.editMinutes)||req.body.editMinutes<1||req.body.editMinutes>MAX_EDIT_MINUTES)throw Error('Tempoh edit mesti 1–10080 minit (maksimum 7 hari).');patch.editMinutes=req.body.editMinutes;}
      if(!Object.keys(patch).length)throw Error('Tetapan tidak sah.');
      await reviewStore.doc('config/review_moderation').set(patch,{merge:true});return res.status(200).json({success:true});
    }
    if(action==='detail'){if(!/^review_[A-Z0-9-]{4,40}$/.test(String(id)))return res.status(400).json({error:'ID tidak sah.'});const snap=await reviewStore.doc('review_pending/'+id).get();let review=snap.data()?.review||null;if(!review){const rSnap=await reviewStore.doc('ratings/'+id).get();if(rSnap.exists)review=rSnap.data()||null;}return res.status(200).json({success:true,review,feedbackImg:review?.feedbackImg||null,feedbackVideo:review?.feedbackVideo||null});}
    if(action==='delete'){const result=await decideSubmission(reviewStore,String(id||''),action);await database.ref('review_private_names/'+String(id||'')).remove();try{await reviewStore.doc('review_push_subs/'+String(id||'')).delete();}catch(_){}return res.status(200).json({success:true,result});}
    const rejectReason=action==='reject'?String(req.body?.reason||'').replace(/[\r\n]+/g,' ').trim().slice(0,220):'';
    const result=await decideSubmission(reviewStore,String(id||''),action,Date.now(),false,rejectReason);
    if(result==='published'||result==='rejected'){await sendReviewStatusPush(reviewStore,String(id||''),result,rejectReason);}
    return res.status(200).json({success:true,result});
  }catch(error){const code=String(error.code||'').toLowerCase();const exhausted=code==='8'||code==='resource-exhausted';console.error('Review moderation failed',{code:error.code||null,message:error.message||'',details:error.details||null});return res.status(error.status||(exhausted?503:400)).json({error:exhausted?'Database review sedang hadkan permintaan atau kuota telah habis. Semak Firestore Usage dan Quotas.':error.code?'Gagal memuatkan moderasi. Semak backend.':error.message});}
};}
export default createModerationHandler();
