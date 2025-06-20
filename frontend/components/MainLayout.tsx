'use client';

import { ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Navbar } from '@/components/layout/navbar';
import { Sidebar } from '@/components/layout/sidebar';
import { SidebarProvider, useSidebar } from '@/context/SidebarContext';
import { cn } from '@/lib/utils';

interface MainLayoutProps {
  children: ReactNode;
}

// LayoutInner used so useSidebar can be read in correct context scope!
function LayoutInner({ children }: MainLayoutProps) {
  const { user, isLoading } = useAuth();
  const { collapsed } = useSidebar();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  // Don't render layout if no user (will be redirected by AuthContext)
  if (!user) {
    return null;
  }

  return (
    <div className="h-full">
      <Navbar />
      {/* Sidebar: fixed, sticky, always present on md+ */}
      <div className="hidden md:flex mt-16 flex-col fixed inset-y-0 z-20">
        <Sidebar />
      </div>
      {/* Main content (shifts horizontally if sidebar is collapsed/expanded) */}
      <main
        className={cn(
          "pt-16 transition-all duration-200",
          collapsed ? "md:pl-[64px]" : "md:pl-[240px]"
        )}
      >
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}

// Provide Sidebar context at the top-level
export default function MainLayout({ children }: MainLayoutProps) {
  return (
    <SidebarProvider>
      <LayoutInner>{children}</LayoutInner>
    </SidebarProvider>
  );
}