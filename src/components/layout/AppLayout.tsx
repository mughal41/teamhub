import * as React from "react"
import { Header } from "./Header"
import { Sidebar } from "./Sidebar"

export function AppLayout({ children, title, breadcrumbs }: { children: React.ReactNode, title: string, breadcrumbs: { label: string, href?: string }[] }) {
  const [isMobileNavOpen, setIsMobileNavOpen] = React.useState(false);

  return (
    <div className="flex bg-surface min-h-screen overflow-x-clip">
      <Sidebar
        mobileOpen={isMobileNavOpen}
        onCloseMobile={() => setIsMobileNavOpen(false)}
      />
      <main className="flex-1 min-w-0 lg:pl-64 pt-14 sm:pt-20 lg:pt-0">
        <Header
          title={title}
          breadcrumbs={breadcrumbs}
          onOpenMobileMenu={() => setIsMobileNavOpen(true)}
        />
        <div className="p-3 sm:p-6 lg:p-8 pb-20 sm:pb-8">
          {children}
        </div>
      </main>
    </div>
  )
}
