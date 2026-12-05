import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import stylistic from '@stylistic/eslint-plugin';
import tseslint from 'typescript-eslint';

const rootDir = dirname(fileURLToPath(import.meta.url));

const parserOptions = {
	projectService: true,
	tsconfigRootDir: rootDir,
};

// every nonempty object literal and object type is written one property per line.
// destructuring bindings and named imports are not records and stay compact.
const expandedRecord = {
	singleLine: {
		maxItems: 0,
	},
};

const config = tseslint.config(
	{
		ignores: ['dist/**', 'node_modules/**'],
	},
	...tseslint.configs.recommendedTypeChecked,
	{
		files: ['**/*.ts'],
		languageOptions: {
			parserOptions,
		},
		plugins: {
			'@stylistic': stylistic,
		},
		rules: {
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/consistent-type-imports': [
				'error',
				{
					prefer: 'type-imports',
				},
			],
			'@typescript-eslint/no-non-null-assertion': 'error',
			'@typescript-eslint/no-floating-promises': 'error',
			'@typescript-eslint/no-misused-promises': 'error',
			'@typescript-eslint/prefer-nullish-coalescing': 'error',
			'@typescript-eslint/switch-exhaustiveness-check': 'error',
			'@typescript-eslint/require-await': 'error',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
				},
			],
			'@stylistic/list-style': [
				'error',
				{
					overrides: {
						'()': 'off',
						'[]': 'off',
						'<>': 'off',
						'{}': 'off',
						ObjectExpression: expandedRecord,
						TSTypeLiteral: expandedRecord,
						TSInterfaceBody: expandedRecord,
					},
				},
			],
		},
	}
);

export default config;
