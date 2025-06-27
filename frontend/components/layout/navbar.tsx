"use client"

import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { Switch } from '@/components/ui/switch'
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu'
import { Car, LogOut, User, Settings, Circle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useState } from 'react'
import Image from 'next/image'

export function Navbar() {
  const { user, logout, updateAvailability } = useAuth()
  const router = useRouter()
  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState(false)

  const handleLogout = async () => {
    try {
      logout()
      toast.success('Logged out successfully')
    } catch (error) {
      toast.error('Failed to logout')
    }
  }

  const handleAvailabilityChange = async (checked: boolean) => {
    if (isUpdatingAvailability) return

    setIsUpdatingAvailability(true)
    try {
      const newAvailability = checked ? 'Available' : 'Unavailable'
      const success = await updateAvailability(newAvailability)
      
      if (success) {
        toast.success(`Status updated to ${newAvailability}`)
      } else {
        toast.error('Failed to update availability')
      }
    } catch (error) {
      toast.error('Failed to update availability')
    } finally {
      setIsUpdatingAvailability(false)
    }
  }

  const getAvailabilityColor = (availability: string) => {
    switch (availability.toLowerCase()) {
      case 'available':
        return 'text-green-500'
      case 'busy':
        return 'text-yellow-500'
      case 'unavailable':
        return 'text-red-500'
      default:
        return 'text-gray-500'
    }
  }

  const getAvailabilityText = (availability: string) => {
    return availability.charAt(0).toUpperCase() + availability.slice(1).toLowerCase()
  }

  if (!user) return null

  return (
    <div className="fixed top-0 inset-x-0 z-50">
      <nav className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4">
          <div className="flex h-16 items-center justify-between">
            <div className="flex items-center space-x-2">
              {/* <span className="text-3xl font-bold">JEEP</span> */}
              
<Image
  src="/image.png"
  alt="Jeep Logo"
  width={100} 
  height={40}
  priority // optional: loads image ASAP for better perceived performance
/>
            </div>
            
            <div className="flex items-center space-x-4">
              <ThemeToggle />
              
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="rounded-full relative">
                    <User className="h-5 w-5" />
                    {/* Availability indicator */}
                    <Circle 
                      className={`absolute -top-1 -right-1 h-3 w-3 ${getAvailabilityColor(user.availability)} fill-current`} 
                    />
                    <span className="sr-only">User menu</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel className="flex flex-col">
                    <span className="font-medium">{user.name}</span>
                    <span className="text-xs text-muted-foreground">@{user.username}</span>
                    <span className={`text-xs font-medium ${
                      user.role === 'Manager' ? 'text-purple-600' : 'text-blue-600'
                    }`}>
                      {user.role}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  
                  {/* User Info */}
                  <div className="px-2 py-2">
                    <div className="text-xs text-muted-foreground space-y-1">
                      {user.email && (
                        <div>Email: {user.email}</div>
                      )}
                      {user.phone && (
                        <div>Phone: {user.phone}</div>
                      )}
                      {user.expertise.length > 0 && (
                        <div>Expertise: {user.expertise.slice(0, 2).join(', ')}{user.expertise.length > 2 ? '...' : ''}</div>
                      )}
                    </div>
                  </div>
                  
                  <DropdownMenuSeparator />
                  
                  {/* Availability Toggle */}
                  <div className="px-2 py-2">
                    <div className="flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">Availability</span>
                        <span className={`text-xs ${getAvailabilityColor(user.availability)}`}>
                          {getAvailabilityText(user.availability)}
                        </span>
                      </div>
                      <Switch
                        checked={user.availability.toLowerCase() === 'available'}
                        onCheckedChange={handleAvailabilityChange}
                        disabled={isUpdatingAvailability}
                      />
                    </div>
                  </div>
                  
                  <DropdownMenuSeparator />
                  
                  <DropdownMenuItem>
                    <User className="mr-2 h-4 w-4" />
                    <span>Profile</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <Settings className="mr-2 h-4 w-4" />
                    <span>Settings</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout}>
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Logout</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </nav>
    </div>
  )
}