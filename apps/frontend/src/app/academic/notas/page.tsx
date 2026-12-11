import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { requireAcademicAccess } from "../access"

export default async function AcademicGradesRedirectPage() {
  const session = await auth()
  await requireAcademicAccess(session)

  redirect("/academic/notas/uni")
}
