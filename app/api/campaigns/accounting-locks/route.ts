import {NextResponse} from 'next/server';
import {z} from 'zod';
import {createSupabaseServerClient} from '@/lib/supabase/server';
export async function GET(request:Request){
 const headers={'Cache-Control':'private, no-store'};
 const campaign=z.string().uuid().safeParse(new URL(request.url).searchParams.get('campaign'));
 if(!campaign.success)return NextResponse.json({error:'Invalid campaign'},{status:400,headers});
 const db=await createSupabaseServerClient();const {data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:'Sign in required'},{status:401,headers});
 const result=await db.rpc('campaign_accounting_lock_documents' as never,{p_campaign:campaign.data} as never);
 if(result.error)return NextResponse.json({error:'Unable to load posted references for this campaign'},{status:403,headers});
 return NextResponse.json(result.data,{headers});
}
