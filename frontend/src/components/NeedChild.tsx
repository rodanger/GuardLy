import { ArrowRight, UserPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from './ui'

export default function NeedChild() {
  return (
    <Card>
      <div className="py-8 text-center">
        <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl border border-wine-light/30 bg-wine/20"><UserPlus className="h-6 w-6 text-wine-light" aria-hidden /></span>
        <p className="mb-1 text-lg font-semibold text-silver-50">Let's get started</p>
        <p className="mb-4 text-sm text-silver-400">Add your child and their tablet to see their activity here.</p>
        <Link to="/devices" className="inline-flex items-center gap-1.5 rounded-lg bg-wine px-4 py-2 text-sm font-medium text-white hover:bg-wine-dark">Go to Devices <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </Card>
  )
}
