module.exports = {
  clearMocks: true,
  moduleFileExtensions: ["js", "json", "ts"],
  moduleNameMapper: {
    "^@dokja/application$": "<rootDir>/../../packages/application/src/index.ts",
    "^@dokja/database$": "<rootDir>/../../packages/database/src/index.ts",
    "^@dokja/domain$": "<rootDir>/../../packages/domain/src/index.ts",
    "^@dokja/providers$": "<rootDir>/../../packages/providers/src/index.ts",
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  rootDir: ".",
  testEnvironment: "node",
  testMatch: ["<rootDir>/src/**/*.spec.ts"],
  transform: {
    "^.+\\.ts$": [
      "ts-jest",
      {
        tsconfig: "<rootDir>/tsconfig.json",
      },
    ],
  },
};
