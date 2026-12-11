import { auth } from "@/auth"
import { AcademicDashboard } from "./AcademicDashboard"
import { requireAcademicAccess } from "./access"

export default async function AcademicPage() {
  const session = await auth()
  await requireAcademicAccess(session)

  return (
    <div className="space-y-6">
      <AcademicDashboard />
    </div>
  )
}
