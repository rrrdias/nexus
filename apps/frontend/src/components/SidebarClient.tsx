"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Activity,
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  GraduationCap,
  History,
  Kanban,
  Landmark,
  Laptop,
  Layers,
  LayoutDashboard,
  Library,
  MapPin,
  PieChart,
  School,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react"

interface SidebarClientProps {
  session: any
  modules: any[]
  initials: string
  basePath?: string
}

export function SidebarClient({ session, modules, initials, basePath = "" }: SidebarClientProps) {
  const pathname = usePathname()
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [isReportsOpen, setIsReportsOpen] = useState(false)
  const [isSchedulingOpen, setIsSchedulingOpen] = useState(false)
  const [isAcademicOpen, setIsAcademicOpen] = useState(false)
  const [isAcademicGradesOpen, setIsAcademicGradesOpen] = useState(false)
  const [isTutoriaOpen, setIsTutoriaOpen] = useState(false)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [justCollapsed, setJustCollapsed] = useState(false)
  // collapsedUIState atrasa a troca de accordion → floating até após a animação terminar,
  // evitando que o floating seja montado enquanto o cursor ainda está sobre a sidebar
  const [collapsedUIState, setCollapsedUIState] = useState(false)

  useEffect(() => {
    setMounted(true)
    const saved = localStorage.getItem("sidebar-collapsed")
    if (saved === "true") {
      setIsCollapsed(true)
      setCollapsedUIState(true)
    }
    if (pathname.startsWith('/relatorios')) {
      setIsReportsOpen(true)
    }
    if (pathname.startsWith('/admin/scheduling')) {
      setIsSchedulingOpen(true)
    }
    if (pathname.startsWith('/academic')) {
      setIsAcademicOpen(true)
    }
    if (pathname.startsWith('/academic/notas')) {
      setIsAcademicGradesOpen(true)
    }
    if (pathname.startsWith('/tutoria')) {
      setIsTutoriaOpen(true)
    }
    setIsMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    const handleToggleMobile = () => setIsMobileOpen((prev) => !prev)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileOpen(false)
    }
    window.addEventListener("nexus:toggle-mobile-sidebar", handleToggleMobile)
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("nexus:toggle-mobile-sidebar", handleToggleMobile)
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  const toggleSidebar = () => {
    setIsTransitioning(true)
    const nextState = !isCollapsed
    setIsCollapsed(nextState)
    localStorage.setItem("sidebar-collapsed", nextState ? "true" : "false")
    
    if (nextState) {
      // Recolhendo: fecha submenu imediatamente para evitar ghost hover
      setIsReportsOpen(false)
      setIsSchedulingOpen(false)
      setIsAcademicOpen(false)
      setIsAcademicGradesOpen(false)
      setIsTutoriaOpen(false)
      setJustCollapsed(true)
      // collapsedUIState só ativa DEPOIS da animação (400ms)
      // para evitar que o floating seja montado com o cursor ainda sobre a sidebar
      setTimeout(() => {
        setCollapsedUIState(true)
      }, 400)
    } else {
      // Expandindo: reverte collapsedUIState imediatamente (o accordion pode aparecer logo)
      setCollapsedUIState(false)
      setJustCollapsed(false)
    }

    // 400ms cobre a animação CSS (300ms) + swap de render do React
    setTimeout(() => {
      setIsTransitioning(false)
    }, 400)
  }

  // Se não estiver montado no cliente, renderiza o estado padrão (expandido) 
  // para evitar divergências visuais (mismatch de hidratação)
  const collapsedState = mounted ? isCollapsed : false

  return (
    <>
      {isMobileOpen && (
        <div
          aria-hidden="true"
          onClick={() => setIsMobileOpen(false)}
          className="md:hidden fixed inset-0 bg-black/40 z-30"
        />
      )}
      <aside 
        onMouseEnter={(e) => {
          if (justCollapsed && !isTransitioning && e.clientX <= 72) {
            setJustCollapsed(false)
          }
        }}
        onMouseMove={(e) => {
          if (justCollapsed && !isTransitioning && e.clientX <= 72) {
            setJustCollapsed(false)
          }
        }}
        className={`bg-navy dark:bg-sidebar dark:border-r dark:border-white/10 flex flex-col h-full shadow-2xl transition-all duration-300 ease-in-out fixed md:relative inset-y-0 left-0 z-40 md:z-30 shrink-0 ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${collapsedState ? "w-[208px] md:w-[72px] md:overflow-visible" : "w-[208px]"}`}
      >
        {/* Botão de Toggle Flutuante (Desktop) */}
        {mounted && (
          <button 
            onClick={toggleSidebar}
            className="hidden md:flex absolute top-5 -right-3 w-6 h-6 rounded-full bg-green-brand border-2 border-navy dark:border-sidebar text-navy items-center justify-center shadow-lg hover:scale-110 hover:bg-green-400 active:scale-95 transition-all z-40 focus:outline-none cursor-pointer"
            title={collapsedState ? "Expandir menu" : "Recolher menu"}
          >
            {collapsedState ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
          </button>
        )}

      {/* Header com Logotipo */}
      <div className={`h-16 shrink-0 flex items-center gap-3 border-b border-white/10 select-none transition-all duration-300 ${collapsedState ? "px-2 justify-center" : "px-4"}`}>
        <div className="w-7 h-7 rounded-[7px] bg-green-brand flex items-center justify-center shrink-0 shadow-inner">
          <svg width="17" height="17" viewBox="0 0 17 17" fill="none">
            <circle cx="8.5" cy="8.5" r="3" fill="#1C2B4A" opacity=".9"/>
            <circle cx="2.5" cy="2.5" r="1.5" fill="#1C2B4A" opacity=".55"/>
            <circle cx="14.5" cy="2.5" r="1.5" fill="#1C2B4A" opacity=".55"/>
            <circle cx="2.5" cy="14.5" r="1.5" fill="#1C2B4A" opacity=".55"/>
            <circle cx="14.5" cy="14.5" r="1.5" fill="#1C2B4A" opacity=".55"/>
            <line x1="5.5" y1="5.5" x2="2.5" y2="2.5" stroke="#1C2B4A" strokeWidth="1.2" opacity=".4"/>
            <line x1="11.5" y1="5.5" x2="14.5" y2="2.5" stroke="#1C2B4A" strokeWidth="1.2" opacity=".4"/>
            <line x1="5.5" y1="11.5" x2="2.5" y2="14.5" stroke="#1C2B4A" strokeWidth="1.2" opacity=".4"/>
            <line x1="11.5" y1="11.5" x2="14.5" y2="14.5" stroke="#1C2B4A" strokeWidth="1.2" opacity=".4"/>
          </svg>
        </div>
        <div className={`transition-all duration-300 ease-in-out overflow-hidden flex flex-col ${collapsedState ? "w-0 h-0 opacity-0 pointer-events-none absolute" : "w-auto opacity-100 relative"}`}>
          <h1 className="text-white font-extrabold text-[15px] tracking-tight whitespace-nowrap">Nexus<span className="text-green-brand font-normal">Hub</span></h1>
          <p className="text-[8px] font-semibold text-white/35 uppercase tracking-widest font-mono whitespace-nowrap">Tecnologias Educacionais</p>
        </div>
      </div>


      {/* Links de Navegação */}
      <nav className={`flex-1 px-4 py-6 space-y-2 ${collapsedState ? "overflow-visible" : "overflow-y-auto overflow-x-hidden"}`}>

        {/* Separador/Título da Seção Módulos */}
        <div className={`relative select-none transition-all duration-300 ${collapsedState ? "my-4 px-1" : "px-3 mb-2 mt-4"}`}>
          <div className={`border-t border-white/10 w-full transition-opacity duration-300 ${collapsedState ? "opacity-100" : "opacity-0 absolute h-0 pointer-events-none"}`} />
          <span className={`text-[9px] font-bold text-white/30 uppercase tracking-widest block transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-h-0 opacity-0 pointer-events-none" : "max-h-4 opacity-100"}`}>
            Módulos
          </span>
        </div>

        {/* Dashboard Link */}
        <Link 
          href="/" 
          className={`flex items-center rounded-lg transition-all duration-300 ease-in-out group relative w-full h-10 px-2.5 justify-start focus:outline-none border-l-2 ${
            pathname === '/'
              ? 'bg-[rgba(45,206,108,0.12)] text-white font-semibold border-green-brand'
              : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
          }`}
        >
          <LayoutDashboard className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
          <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
            Dashboard
          </span>

          {/* Balão Tooltip Lateral */}
          {collapsedState && (
            <span className={`absolute left-[48px] top-1/2 -translate-y-1/2 ml-2 bg-navy border border-white/10 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-md shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 pointer-events-none select-none after:content-[''] after:absolute after:right-full after:top-1/2 after:-translate-y-1/2 after:border-4 after:border-transparent after:border-r-navy ${
              isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
            }`}>
              Dashboard
            </span>
          )}
        </Link>

        {/* Módulos do Usuário */}
        {(() => {
          const hasTutoriaGeral = modules.some((m) => m.slug === 'tutoria' || m.name === 'Tutoria')
          const hasTutoriaTeologia = modules.some((m) => m.slug === 'tutoria-teologia')
          const firstTutoriaModuleId = modules.find(
            (m) => m.slug === 'tutoria' || m.name === 'Tutoria' || m.slug === 'tutoria-teologia'
          )?.id

          return modules.map((sys) => {
          const isActive = pathname.startsWith(sys.pathUrl) || (sys.name === 'AVA Reports' && pathname.startsWith('/relatorios'))
          
          if (sys.name === 'AVA Reports') {
            return (
              <div key={sys.id} className="group relative w-full">
                <button 
                  onClick={() => {
                    if (!collapsedState) {
                      setIsReportsOpen(!isReportsOpen)
                    }
                  }}
              className={`flex items-center justify-between rounded-lg transition-all duration-300 ease-in-out cursor-pointer w-full h-10 px-2.5 focus:outline-none border-l-2 ${
                isActive
                  ? 'bg-[rgba(45,206,108,0.12)] text-white font-medium border-green-brand'
                  : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
              }`}
                >
                  <div className="flex items-center">
                    <BarChart3 className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
                    <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                      {sys.name}
                    </span>
                  </div>
                  <ChevronRight 
                    className={`w-4 h-4 transition-all duration-300 opacity-50 shrink-0 ${
                      collapsedState ? "w-0 opacity-0 pointer-events-none" : "w-4 opacity-50"
                    } ${isReportsOpen && !collapsedState ? "rotate-90" : ""}`} 
                  />
                </button>
                
                {/* Submenu Area - Dual rendering based on collapsedUIState com delay */}
                {collapsedUIState ? (
                  /* Collapsed state: Floating submenu on hover */
                  <div className={`absolute left-full top-0 ml-3 w-56 bg-navy border border-white/10 shadow-2xl rounded-lg py-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pointer-events-none group-hover:pointer-events-auto before:content-[''] before:absolute before:-left-16 before:-top-8 before:-bottom-8 before:w-16 ${
                    isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                  }`}>
                    <div className="px-4 py-1.5 border-b border-white/5 text-[11px] font-bold text-white/40 uppercase tracking-wider mb-2 select-none">
                      Relatório Acadêmico AVA
                    </div>
                    <div className="px-2 py-1 space-y-1">
                      <Link href="/relatorios" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/relatorios' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                        <PieChart className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                        <span>Visão Geral</span>
                      </Link>
                      <Link href="/relatorios/consolidado/ead" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/ead' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                        <Laptop className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                        <span>EaD</span>
                      </Link>
                      <Link href="/relatorios/consolidado/uni" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/uni' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                        <Building2 className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                        <span>Online Uni</span>
                      </Link>
                      <Link href="/relatorios/consolidado/uniego" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/uniego' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                        <Landmark className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                        <span>Online UNIEGO</span>
                      </Link>
                      <Link href="/relatorios/consolidado/raizes" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/raizes' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                        <School className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                        <span>Online Raízes</span>
                      </Link>
                      <Link href="/relatorios/consolidado/eefn" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/eefn' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                        <BookOpen className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                        <span>Online EEFN</span>
                      </Link>
                    </div>
                  </div>
                ) : (
                  /* Expanded state: Accordion sub-list with direct institution links */
                  <div 
                    className={`pl-11 pr-3 space-y-1 relative before:content-[''] before:absolute before:left-5 before:top-0 before:bottom-2 before:w-[1px] before:bg-white/10 overflow-hidden transition-all duration-300 ease-in-out ${
                      isReportsOpen && !isTransitioning ? "max-h-[340px] opacity-100 py-2" : "max-h-0 opacity-0 py-0 pointer-events-none"
                    }`}
                  >
                    <Link href="/relatorios" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/relatorios' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                      <PieChart className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                      <span>Visão Geral</span>
                    </Link>
                    <Link href="/relatorios/consolidado/ead" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/ead' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                      <Laptop className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                      <span>EaD</span>
                    </Link>
                    <Link href="/relatorios/consolidado/uni" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/uni' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                      <Building2 className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                      <span>Online Uni</span>
                    </Link>
                    <Link href="/relatorios/consolidado/uniego" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/uniego' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                      <Landmark className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                      <span>Online UNIEGO</span>
                    </Link>
                    <Link href="/relatorios/consolidado/raizes" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/raizes' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                      <School className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                      <span>Online Raízes</span>
                    </Link>
                    <Link href="/relatorios/consolidado/eefn" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/relatorios/consolidado/eefn' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                      <BookOpen className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                      <span>Online EEFN</span>
                    </Link>
                  </div>
                )}
              </div>
            )
          }


          if (sys.slug === 'backoffice' || sys.slug === 'scheduling' || sys.name === 'Backoffice Agendamentos') {
            return (
              <div key={sys.id} className="group relative w-full text-left">
                <button 
                  onClick={() => {
                    if (!collapsedState) {
                      setIsSchedulingOpen(!isSchedulingOpen)
                    }
                  }}
                  className={`flex items-center justify-between rounded-lg transition-all duration-300 ease-in-out cursor-pointer w-full h-10 px-2.5 focus:outline-none border-l-2 ${
                    isActive
                      ? 'bg-[rgba(45,206,108,0.12)] text-white font-medium border-green-brand'
                      : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
                  }`}
                >
                  <div className="flex items-center">
                    <Calendar className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
                    <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                      Backoffice
                    </span>
                  </div>
                  <ChevronRight 
                    className={`w-4 h-4 transition-all duration-300 opacity-50 shrink-0 ${
                      collapsedState ? "w-0 opacity-0 pointer-events-none" : "w-4 opacity-50"
                     } ${isSchedulingOpen && !collapsedState ? "rotate-90" : ""}`} 
                  />
                </button>
                
                {/* Submenu Area */}
                {collapsedUIState ? (
                  /* Collapsed floating menu */
                  <div className={`absolute left-full top-0 ml-3 w-52 bg-navy border border-white/10 shadow-2xl rounded-lg py-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pointer-events-none group-hover:pointer-events-auto before:content-[''] before:absolute before:-left-16 before:-top-8 before:-bottom-8 before:w-16 ${
                    isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                  }`}>
                    <div className="px-4 py-1.5 border-b border-white/5 text-[11px] font-bold text-white/40 uppercase tracking-wider mb-2 select-none">
                      Backoffice
                    </div>
                    <div className="px-2 py-1 space-y-1">
                      <Link href="/admin/scheduling" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-2 rounded-md transition-colors ${pathname === '/admin/scheduling' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/60 hover:bg-navy-light/40'}`}>
                        <CalendarCheck className="w-3.5 h-3.5 shrink-0" /> Painel Geral
                      </Link>
                      <Link href="/admin/scheduling/locals" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-2 rounded-md transition-colors ${pathname === '/admin/scheduling/locals' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/60 hover:bg-navy-light/40'}`}>
                        <MapPin className="w-3.5 h-3.5 shrink-0" /> Gerenciar Polos
                      </Link>
                      <Link href="/admin/scheduling/slots" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-2 rounded-md transition-colors ${pathname === '/admin/scheduling/slots' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/60 hover:bg-navy-light/40'}`}>
                        <Clock className="w-3.5 h-3.5 shrink-0" /> Datas e Vagas
                      </Link>
                    </div>
                  </div>
                ) : (
                  /* Expanded list menu */
                  <div 
                    className={`pl-11 pr-3 space-y-1 relative before:content-[''] before:absolute before:left-5 before:top-0 before:bottom-2 before:w-[1px] before:bg-white/10 overflow-hidden transition-all duration-300 ease-in-out ${
                      isSchedulingOpen && !isTransitioning ? "max-h-[300px] opacity-100 py-2" : "max-h-0 opacity-0 py-0 pointer-events-none"
                    }`}
                  >
                    <Link href="/admin/scheduling" className={`flex items-center gap-2 text-[11px] hover:text-white py-2 px-2.5 rounded-md transition-colors ${pathname === '/admin/scheduling' ? 'text-green-brand font-medium bg-white/5' : 'text-white/50 hover:bg-white/5'}`}>
                      <CalendarCheck className="w-3.5 h-3.5 shrink-0 text-green-dark" /> Painel Geral
                    </Link>
                    <Link href="/admin/scheduling/locals" className={`flex items-center gap-2 text-[11px] hover:text-white py-2 px-2.5 rounded-md transition-colors ${pathname === '/admin/scheduling/locals' ? 'text-green-brand font-medium bg-white/5' : 'text-white/50 hover:bg-white/5'}`}>
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-green-dark" /> Gerenciar Polos
                    </Link>
                    <Link href="/admin/scheduling/slots" className={`flex items-center gap-2 text-[11px] hover:text-white py-2 px-2.5 rounded-md transition-colors ${pathname === '/admin/scheduling/slots' ? 'text-green-brand font-medium bg-white/5' : 'text-white/50 hover:bg-white/5'}`}>
                      <Clock className="w-3.5 h-3.5 shrink-0 text-green-dark" /> Datas e Vagas
                    </Link>
                  </div>
                )}
              </div>
            )
          }

          if (sys.slug === 'academic' || sys.name === 'Módulo Acadêmico') {
            const isSubActive = pathname.startsWith('/academic')
            return (
              <div key={sys.id} className="group relative w-full text-left">
                <button 
                  onClick={() => {
                    if (!collapsedState) {
                      setIsAcademicOpen(!isAcademicOpen)
                    }
                  }}
                  className={`flex items-center justify-between rounded-lg transition-all duration-300 ease-in-out cursor-pointer w-full h-10 px-2.5 focus:outline-none border-l-2 ${
                    isSubActive
                      ? 'bg-[rgba(45,206,108,0.12)] text-white font-medium border-green-brand'
                      : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
                  }`}
                >
                  <div className="flex items-center">
                    <GraduationCap className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
                    <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                      {sys.name}
                    </span>
                  </div>
                  <ChevronRight 
                    className={`w-4 h-4 transition-all duration-300 opacity-50 shrink-0 ${
                      collapsedState ? "w-0 opacity-0 pointer-events-none" : "w-4 opacity-50"
                     } ${isAcademicOpen && !collapsedState ? "rotate-90" : ""}`} 
                  />
                </button>
                
                {/* Submenu Area */}
                {collapsedUIState ? (
                  /* Collapsed floating menu */
                  <div className={`absolute left-full top-0 ml-3 w-56 bg-navy border border-white/10 shadow-2xl rounded-lg py-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pointer-events-none group-hover:pointer-events-auto before:content-[''] before:absolute before:-left-16 before:-top-8 before:-bottom-8 before:w-16 ${
                    isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                  }`}>
                    <div className="px-4 py-1.5 border-b border-white/5 text-[11px] font-bold text-white/40 uppercase tracking-wider mb-2 select-none">
                      {sys.name}
                    </div>
                    <div className="px-2 py-1 space-y-1">
                      <Link href="/academic" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-2 rounded-md transition-colors ${pathname === '/academic' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/75 hover:bg-navy-light/40'}`}>
                        <Database className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                        <span>Consultar Registros</span>
                      </Link>
                      <div className="pt-1 mt-1 border-t border-white/5">
                        <div className={`flex items-center gap-2 text-[11px] px-3 py-1.5 font-semibold ${pathname.startsWith('/academic/notas') ? 'text-green-brand' : 'text-white/60'}`}>
                          <Award className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                          <span>Integração de Notas</span>
                        </div>
                        <div className="pl-3 space-y-0.5 mt-0.5">
                          <Link href="/academic/notas/uni" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/uni') && !pathname.startsWith('/academic/notas/uniego') ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/70 hover:bg-navy-light/40'}`}>
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span>UniEVANGÉLICA</span>
                          </Link>
                          <Link href="/academic/notas/uniego" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/uniego') ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/70 hover:bg-navy-light/40'}`}>
                            <Landmark className="w-3.5 h-3.5 shrink-0" />
                            <span>FAEGO / UNIEGO</span>
                          </Link>
                          <Link href="/academic/notas/raizes" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/raizes') ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/70 hover:bg-navy-light/40'}`}>
                            <School className="w-3.5 h-3.5 shrink-0" />
                            <span>RAÍZES</span>
                          </Link>
                          <Link href="/academic/notas/florence" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/florence') ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/70 hover:bg-navy-light/40'}`}>
                            <Library className="w-3.5 h-3.5 shrink-0" />
                            <span>FLORENCE</span>
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Expanded list menu */
                  <div 
                    className={`pl-9 pr-2.5 space-y-1 relative before:content-[''] before:absolute before:left-5 before:top-0 before:bottom-2 before:w-[1px] before:bg-white/10 overflow-hidden transition-all duration-300 ease-in-out ${
                      isAcademicOpen && !isTransitioning ? "max-h-[520px] opacity-100 py-2" : "max-h-0 opacity-0 py-0 pointer-events-none"
                    }`}
                  >
                    <Link href="/academic" className={`flex items-center gap-2 text-[11px] hover:text-white py-2 px-2.5 rounded-md transition-colors ${pathname === '/academic' ? 'text-green-brand font-medium bg-white/5' : 'text-white/60 hover:bg-white/5'}`}>
                      <Database className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                      <span>Consultar Registros</span>
                    </Link>

                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => setIsAcademicGradesOpen(!isAcademicGradesOpen)}
                        aria-expanded={isAcademicGradesOpen}
                        className={`flex items-center justify-between w-full text-[11px] hover:text-white py-2 px-2.5 rounded-md transition-colors cursor-pointer focus:outline-none ${
                          pathname.startsWith('/academic/notas')
                            ? 'text-green-brand font-semibold bg-white/5'
                            : 'text-white/60 hover:bg-white/5'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Award className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                          <span className="truncate">Integração de Notas</span>
                        </span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform duration-200 ${
                            isAcademicGradesOpen ? "rotate-90" : ""
                          }`}
                        />
                      </button>

                      <div
                        className={`pl-4 space-y-0.5 relative before:content-[''] before:absolute before:left-2 before:top-0 before:bottom-1.5 before:w-[1px] before:bg-white/10 overflow-hidden transition-all duration-300 ease-in-out ${
                          isAcademicGradesOpen ? "max-h-[220px] opacity-100 py-1" : "max-h-0 opacity-0 py-0 pointer-events-none"
                        }`}
                      >
                        <Link href="/academic/notas/uni" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/uni') && !pathname.startsWith('/academic/notas/uniego') ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/65 hover:bg-white/5'}`}>
                          <Building2 className="w-3.5 h-3.5 shrink-0" />
                          <span>UniEVANGÉLICA</span>
                        </Link>
                        <Link href="/academic/notas/uniego" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/uniego') ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/65 hover:bg-white/5'}`}>
                          <Landmark className="w-3.5 h-3.5 shrink-0" />
                          <span>FAEGO / UNIEGO</span>
                        </Link>
                        <Link href="/academic/notas/raizes" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/raizes') ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/65 hover:bg-white/5'}`}>
                          <School className="w-3.5 h-3.5 shrink-0" />
                          <span>RAÍZES</span>
                        </Link>
                        <Link href="/academic/notas/florence" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname.startsWith('/academic/notas/florence') ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/65 hover:bg-white/5'}`}>
                          <Library className="w-3.5 h-3.5 shrink-0" />
                          <span>FLORENCE</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          }

          if (sys.slug === 'tutoria' || sys.name === 'Tutoria' || sys.slug === 'tutoria-teologia') {
            if (sys.id !== firstTutoriaModuleId) {
              return null
            }
            const isSubActive = pathname.startsWith('/tutoria')
            return (
              <div key="tutoria-group" className="group relative w-full text-left">
                <button 
                  onClick={() => {
                    if (!collapsedState) {
                      setIsTutoriaOpen(!isTutoriaOpen)
                    }
                  }}
                  className={`flex items-center justify-between rounded-lg transition-all duration-300 ease-in-out cursor-pointer w-full h-10 px-2.5 focus:outline-none border-l-2 ${
                    isSubActive
                      ? 'bg-[rgba(45,206,108,0.12)] text-white font-medium border-green-brand'
                      : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
                  }`}
                >
                  <div className="flex items-center">
                    <Sparkles className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
                    <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                      Tutoria
                    </span>
                  </div>
                  <ChevronRight 
                    className={`w-4 h-4 transition-all duration-300 opacity-50 shrink-0 ${
                      collapsedState ? "w-0 opacity-0 pointer-events-none" : "w-4 opacity-50"
                    } ${isTutoriaOpen && !collapsedState ? "rotate-90" : ""}`} 
                  />
                </button>
                
                {/* Submenu Area */}
                {collapsedUIState ? (
                  /* Collapsed floating menu */
                  <div className={`absolute left-full top-0 ml-3 w-52 bg-navy border border-white/10 shadow-2xl rounded-lg py-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pointer-events-none group-hover:pointer-events-auto before:content-[''] before:absolute before:-left-16 before:-top-8 before:-bottom-8 before:w-16 ${
                    isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                  }`}>
                    <div className="px-4 py-1.5 border-b border-white/5 text-[11px] font-bold text-white/40 uppercase tracking-wider mb-2 select-none">
                      Tutoria
                    </div>
                    <div className="px-2 py-1 space-y-1">
                      {hasTutoriaGeral && (
                        <>
                          <Link href="/tutoria" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/tutoria' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                            <Activity className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                            <span>Acompanhamento</span>
                          </Link>
                          <Link href="/tutoria/kanban" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/tutoria/kanban' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                            <Kanban className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                            <span>Atendimentos Kanban</span>
                          </Link>
                        </>
                      )}
                      {hasTutoriaTeologia && (
                        <Link href="/tutoria/teologia" className={`flex items-center gap-2 text-[11px] hover:text-white px-3 py-1.5 rounded-md transition-colors ${pathname === '/tutoria/teologia' ? 'bg-navy-light text-green-brand font-semibold' : 'text-white/80 hover:bg-navy-light/40 font-medium'}`}>
                          <BookMarked className="w-3.5 h-3.5 shrink-0 text-green-brand" />
                          <span>Teologia</span>
                        </Link>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Expanded list menu */
                  <div 
                    className={`pl-11 pr-3 space-y-1 relative before:content-[''] before:absolute before:left-5 before:top-0 before:bottom-2 before:w-[1px] before:bg-white/10 overflow-hidden transition-all duration-300 ease-in-out ${
                      isTutoriaOpen && !isTransitioning ? "max-h-[300px] opacity-100 py-2" : "max-h-0 opacity-0 py-0 pointer-events-none"
                    }`}
                  >
                    {hasTutoriaGeral && (
                      <>
                        <Link href="/tutoria" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/tutoria' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                          <Activity className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                          <span>Acompanhamento</span>
                        </Link>
                        <Link href="/tutoria/kanban" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/tutoria/kanban' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                          <Kanban className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                          <span>Atendimentos Kanban</span>
                        </Link>
                      </>
                    )}
                    {hasTutoriaTeologia && (
                      <Link href="/tutoria/teologia" className={`flex items-center gap-2 text-[11px] hover:text-white py-1.5 px-2.5 rounded-md transition-colors ${pathname === '/tutoria/teologia' ? 'text-green-brand font-semibold bg-navy-light' : 'text-white/70 hover:bg-navy-light/40 font-medium'}`}>
                        <BookMarked className="w-3.5 h-3.5 shrink-0 text-green-dark" />
                        <span>Teologia</span>
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )
          }

          // Módulos normais sem filhos
          const slug = (sys.slug || '').toLowerCase()
          const Icon =
            slug === 'academic' || sys.name === 'Módulo Acadêmico'
              ? GraduationCap
              : slug === 'ava'
                ? BarChart3
                : slug === 'tutoria' || slug === 'tutoria-teologia'
                  ? Sparkles
                  : slug === 'scheduling' || slug === 'backoffice'
                    ? Calendar
                    : slug === 'users'
                      ? Users
                      : slug === 'groups'
                        ? ShieldCheck
                        : slug === 'logs' || slug === 'audit'
                          ? History
                          : Layers

          return (
            <Link 
              key={sys.id} 
              href={sys.pathUrl} 
              className={`flex items-center rounded-lg transition-all duration-300 ease-in-out group relative w-full h-10 px-2.5 justify-start focus:outline-none border-l-2 ${
                isActive
                  ? 'bg-[rgba(45,206,108,0.12)] text-white font-semibold border-green-brand'
                  : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
              <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                {sys.name}
              </span>

              {/* Balão Tooltip Lateral */}
              {collapsedState && (
                <span className={`absolute left-[48px] top-1/2 -translate-y-1/2 ml-2 bg-navy border border-white/10 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-md shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 pointer-events-none select-none after:content-[''] after:absolute after:right-full after:top-1/2 after:-translate-y-1/2 after:border-4 after:border-transparent after:border-r-navy ${
                  isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                }`}>
                  {sys.name}
                </span>
              )}
            </Link>
          )
        })
        })()}

        {/* Administração do SuperAdmin */}
        {session?.user?.isSuperAdmin && (
          <>
            {/* Separador/Título da Seção Administração */}
            <div className={`relative select-none transition-all duration-300 ${collapsedState ? "my-4 px-1" : "px-3 mb-2 mt-6"}`}>
              <div className={`border-t border-white/10 w-full transition-opacity duration-300 ${collapsedState ? "opacity-100" : "opacity-0 absolute h-0 pointer-events-none"}`} />
              <span className={`text-[9px] font-bold text-white/30 uppercase tracking-widest block transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-h-0 opacity-0 pointer-events-none" : "max-h-4 opacity-100"}`}>
                Administração
              </span>
            </div>
            
            <Link 
              href="/admin/users" 
              className={`flex items-center rounded-lg transition-all duration-300 ease-in-out group relative w-full h-10 px-2.5 justify-start focus:outline-none border-l-2 ${
                pathname.startsWith('/admin/users')
                  ? 'bg-[rgba(45,206,108,0.12)] text-white font-semibold border-green-brand'
                  : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
              }`}
            >
              <Users className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
              <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                Usuários e Acessos
              </span>

              {/* Balão Tooltip Lateral */}
              {collapsedState && (
                <span className={`absolute left-[48px] top-1/2 -translate-y-1/2 ml-2 bg-navy border border-white/10 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-md shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 pointer-events-none select-none after:content-[''] after:absolute after:right-full after:top-1/2 after:-translate-y-1/2 after:border-4 after:border-transparent after:border-r-navy ${
                  isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                }`}>
                  Usuários e Acessos
                </span>
              )}
            </Link>
            
            <Link 
              href="/admin/groups" 
              className={`flex items-center rounded-lg transition-all duration-300 ease-in-out group relative w-full h-10 px-2.5 justify-start focus:outline-none border-l-2 ${
                pathname.startsWith('/admin/groups')
                  ? 'bg-[rgba(45,206,108,0.12)] text-white font-semibold border-green-brand'
                  : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
              }`}
            >
              <ShieldCheck className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
              <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                Grupos e Permissões
              </span>

              {/* Balão Tooltip Lateral */}
              {collapsedState && (
                <span className={`absolute left-[48px] top-1/2 -translate-y-1/2 ml-2 bg-navy border border-white/10 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-md shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 pointer-events-none select-none after:content-[''] after:absolute after:right-full after:top-1/2 after:-translate-y-1/2 after:border-4 after:border-transparent after:border-r-navy ${
                  isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                }`}>
                  Grupos e Permissões
                </span>
              )}
            </Link>

            <Link 
              href="/admin/logs" 
              className={`flex items-center rounded-lg transition-all duration-300 ease-in-out group relative w-full h-10 px-2.5 justify-start focus:outline-none border-l-2 ${
                pathname.startsWith('/admin/logs')
                  ? 'bg-[rgba(45,206,108,0.12)] text-white font-semibold border-green-brand'
                  : 'text-white/50 hover:bg-navy-light hover:text-white border-transparent'
              }`}
            >
              <History className="w-5 h-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
              <span className={`text-[12px] font-medium whitespace-nowrap transition-all duration-300 ease-in-out overflow-hidden ${collapsedState ? "max-w-0 opacity-0 pointer-events-none ml-0" : "max-w-[180px] opacity-100 ml-3"}`}>
                Logs de Auditoria
              </span>

              {/* Balão Tooltip Lateral */}
              {collapsedState && (
                <span className={`absolute left-[48px] top-1/2 -translate-y-1/2 ml-2 bg-navy border border-white/10 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-md shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 pointer-events-none select-none after:content-[''] after:absolute after:right-full after:top-1/2 after:-translate-y-1/2 after:border-4 after:border-transparent after:border-r-navy ${
                  isTransitioning || justCollapsed ? "!opacity-0 !invisible !pointer-events-none" : ""
                }`}>
                  Logs de Auditoria
                </span>
              )}
            </Link>
          </>
        )}
      </nav>
      </aside>
    </>
  )
}
