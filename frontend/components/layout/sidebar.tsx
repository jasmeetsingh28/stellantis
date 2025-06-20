"use client"

import { useAuth } from '@/context/AuthContext'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  Users,
  CheckSquare,
  ChartAreaIcon,
  ChevronLeft,
  ChevronRight
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSidebar } from '@/context/SidebarContext' // see notes below
import { Tooltip, TooltipProvider, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const managerRoutes = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
  { label: 'Employees', icon: Users, href: '/employees' },
  { label: 'TimeSheet', icon: ChartAreaIcon, href: '/timesheet' },
]
const technicianRoutes = [
  { label: 'My Tasks', icon: CheckSquare, href: '/my-tasks' },
]

export function Sidebar() {
  const { user } = useAuth()
  const pathname = usePathname()
  const { collapsed, toggleSidebar } = useSidebar() // get state/control from context

  if (!user) return null

  const routes = user.role === 'Manager' ? managerRoutes : technicianRoutes

  return (
    <aside
      className={cn(
        "flex flex-col h-full bg-muted/30 border-r transition-all duration-200 ease-in-out z-30",
        collapsed ? "w-[64px] min-w-[64px]" : "w-[240px] min-w-[240px]"
      )}
      style={{ height: '100vh', position: 'sticky', top: 0 }}
    >
      {/* Minimize/Expand Button */}
      <div className="flex items-center justify-end px-2 pt-3 pb-1">
        <button
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={toggleSidebar}
          className="p-2 rounded hover:bg-primary/10 transition"
        >
          {collapsed ? (
            <ChevronRight className="h-5 w-5" />
          ) : (
            <ChevronLeft className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* Navigation */}
      <div className={cn(
        "flex-1 px-2 py-3 flex flex-col gap-2 overflow-y-auto",
        collapsed && "items-center px-1"
      )}>
        {routes.map((route) => {
          const active = pathname === route.href
          const iconElement = (
            <route.icon
              className={cn(
                "h-6 w-6",
                active ? "text-primary" : "text-muted-foreground"
              )}
            />
          )
          return collapsed ? (
            <TooltipProvider key={route.href}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href={route.href}
                    aria-label={route.label}
                    className={cn(
                      "flex items-center justify-center w-[44px] h-[44px] rounded-lg transition hover:bg-primary/10",
                      active && "bg-primary/10"
                    )}
                  >
                    {iconElement}
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right" className="ml-2">
                  {route.label}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <Link
              key={route.href}
              href={route.href}
              className={cn(
                "flex items-center p-3 w-full rounded-lg font-medium transition group",
                active
                  ? "text-primary bg-primary/10"
                  : "text-muted-foreground hover:text-primary hover:bg-primary/10"
              )}
            >
              <route.icon className={cn("h-6 w-6 mr-3", active && "text-primary")} />
              <span className="truncate">{route.label}</span>
            </Link>
          )
        })}
      </div>
    </aside>
  )
}