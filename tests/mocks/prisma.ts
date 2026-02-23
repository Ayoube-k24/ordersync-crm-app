import { vi } from "vitest";

/**
 * Returns a fresh mock Prisma client for use in individual tests.
 * Each model has standard CRUD methods as vi.fn() stubs.
 */
export function createMockPrismaClient() {
  const mockCrud = () => ({
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue(null),
    findUnique: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({ id: "mock-id" }),
    update: vi.fn().mockResolvedValue({ id: "mock-id" }),
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    delete: vi.fn().mockResolvedValue({ id: "mock-id" }),
    deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    count: vi.fn().mockResolvedValue(0),
  });

  return {
    session: mockCrud(),
    crmConnection: mockCrud(),
    apiKey: mockCrud(),
    oAuthClient: mockCrud(),
    oAuthToken: mockCrud(),
    accessLog: mockCrud(),
  };
}

export type MockPrismaClient = ReturnType<typeof createMockPrismaClient>;
