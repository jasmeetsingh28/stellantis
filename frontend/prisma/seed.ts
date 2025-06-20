import { PrismaClient, Role } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  // Create default users
  const manager = await prisma.user.upsert({
    where: { username: 'manager1' },
    update: {},
    create: {
      name: 'John Manager',
      username: 'manager1',
      password: '1234',
      email: 'manager@dealership.com',
      phone: '+1234567890',
      role: Role.Manager,
      skillLevel: 5,
      availability: 'Available',
      expertise: ['Management', 'Quality Control', 'Customer Service']
    }
  })

  const tech1 = await prisma.user.upsert({
    where: { username: 'tech1' },
    update: {},
    create: {
      name: 'Mike Technician',
      username: 'tech1',
      password: 'abcd',
      email: 'tech1@dealership.com',
      phone: '+1234567891',
      role: Role.Technician,
      skillLevel: 4,
      availability: 'Available',
      expertise: ['Engine Repair', 'Oil Change', 'Brake Service']
    }
  })

  const tech2 = await prisma.user.upsert({
    where: { username: 'tech2' },
    update: {},
    create: {
      name: 'Sarah Mechanic',
      username: 'tech2',
      password: 'efgh',
      email: 'tech2@dealership.com',
      phone: '+1234567892',
      role: Role.Technician,
      skillLevel: 3,
      availability: 'Available',
      expertise: ['Tyre Service', 'Car Wash', 'Interior Cleaning']
    }
  })

  console.log({ manager, tech1, tech2 })
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })