import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient, DEMO_COOKIE } from '../../lib/supabase/server';

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  const cookieStore = await cookies();
  cookieStore.delete(DEMO_COOKIE);
  return NextResponse.redirect(new URL('/', request.url));
}
