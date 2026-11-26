if (!process.env.DATABASE_URL?.includes("_test")) {
  throw new Error("Refusing to run tests: TEST_DATABASE_URL must point to a *_test database");
}
