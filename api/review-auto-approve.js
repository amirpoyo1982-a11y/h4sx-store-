import {timingSafeEqual} from 'node:crypto';
import {firebaseServices} from './admin-sessions.js';
import {approveDue} from '../lib/review-moderation.js';
import {sendReviewStatusPush} from '../lib/review-push.js';
import {isSupabaseConfigured,createSupabaseFirestore} from '../lib/supabase-firestore.js';
export function createAutoApproveHandler(getServices=firebaseServices){return async function(req,res){
  res.setHeader('Cache-Control','no-store');if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method tidak dibenarkan.'});
  const secret=process.env.REVIEW_CRON_SECRET;if(!secret||secret.length<32)return res.status(503).json({error:'Tetapkan REVIEW_CRON_SECRET dalam Vercel.'});
  const actual=Buffer.from(String(req.headers?.authorization||'')),expected=Buffer.from('Bearer '+secret);
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return res.status(401).json({error:'Unauthorized'});
  try{
    const reviewStore=isSupabaseConfigured()?createSupabaseFirestore():(await getServices()).firestore;
    const result=await approveDue(reviewStore);
    await Promise.all((result.approvedIds||[]).map(id=>sendReviewStatusPush(reviewStore,id,'published')));
    const {approvedIds,...summary}=result;
    return res.status(200).json(summary);
  }catch(error){console.error('Review cron failed',error.code||error.message);return res.status(503).json({error:'Auto-approve gagal. Semak konfigurasi backend.'});}
};}
export default createAutoApproveHandler();
