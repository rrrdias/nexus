import { auth } from "@/auth"
import { AcademicGradesClient } from "../AcademicGradesClient"
import { requireAcademicAccess } from "../../access"

export default async function AcademicGradesFlorencePage() {
  const session = await auth()
  await requireAcademicAccess(session)

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      <AcademicGradesClient unitSlug="florence" />
    </div>
  )
}
