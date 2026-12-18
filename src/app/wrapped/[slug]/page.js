import { createAdminClient } from '@/lib/supabase/admin'
import WrappedClient from '@/components/wrapped/WrappedClient'

export const metadata = {
  title: 'Your Church Wrapped',
  robots: { index: false, follow: false },   // member-facing, never in search results
}
export const dynamic = 'force-dynamic'

export default async function WrappedPage({ params }) {
  const { slug } = await params
  const admin = createAdminClient()
  const { data: church } = await admin.from('churches')
    .select('name, wrapped_enabled').eq('wrapped_slug', String(slug).toLowerCase()).maybeSingle()

  const active = !!church?.wrapped_enabled
  return (
    <WrappedClient
      slug={String(slug).toLowerCase()}
      churchName={active ? church.name : null}
      year={new Date().getUTCFullYear()}
    />
  )
}
