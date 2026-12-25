import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const prismaN1Rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow Prisma queries awaited inside loops (N+1). Use batch load + Map.",
    },
    schema: [],
    messages: {
      n1: "Avoid N+1 query inside loop – use loadManyByIds + Map or batch Prisma operations.",
    },
  },
  create(context) {
    const loopTypes = new Set([
      "ForStatement",
      "ForInStatement",
      "ForOfStatement",
      "WhileStatement",
      "DoWhileStatement",
    ]);

    function isLoop(node) {
      return !!node && loopTypes.has(node.type);
    }

    function isMapOrForEachCall(node) {
      if (!node || node.type !== "CallExpression") return false;
      const callee = node.callee;
      return (
        callee &&
        callee.type === "MemberExpression" &&
        !callee.computed &&
        callee.property &&
        (callee.property.name === "map" || callee.property.name === "forEach")
      );
    }

    function isPrismaQuery(node) {
      if (!node || node.type !== "CallExpression") return false;
      const callee = node.callee;
      if (!callee || callee.type !== "MemberExpression") return false;
      const prop = callee.property;
      if (!prop || prop.type !== "Identifier") return false;
      const queryNames = new Set([
        "findUnique",
        "findUniqueOrThrow",
        "findFirst",
        "findFirstOrThrow",
        "findMany",
        "count",
        "aggregate",
        "groupBy",
        "create",
        "createMany",
        "update",
        "updateMany",
        "upsert",
        "delete",
        "deleteMany",
      ]);
      if (!queryNames.has(prop.name)) return false;
      // Match db.<model>.<query>() or tx.<model>.<query>() or prisma.<model>.<query>()
      const obj = callee.object;
      if (!obj || obj.type !== "MemberExpression") return false;
      const root = obj.object;
      return root && root.type === "Identifier" && ["db", "tx", "prisma"].includes(root.name);
    }

    function insideLoopOrIterCallback(node) {
      const ancestors = context.sourceCode.getAncestors(node);
      for (let i = ancestors.length - 1; i >= 0; i--) {
        const a = ancestors[i];
        if (isLoop(a)) return true;
        if (
          (a.type === "ArrowFunctionExpression" || a.type === "FunctionExpression") &&
          i > 0 &&
          isMapOrForEachCall(ancestors[i - 1])
        ) {
          // ensure this function is the callback arg of map/forEach
          const call = ancestors[i - 1];
          if (call.arguments && call.arguments.includes(a)) return true;
        }
      }
      return false;
    }

    return {
      AwaitExpression(node) {
        if (!isPrismaQuery(node.argument)) return;
        if (insideLoopOrIterCallback(node)) {
          context.report({ node, messageId: "n1" });
        }
      },
    };
  },
};

const prismaN1Plugin = { rules: { "no-n1-loop": prismaN1Rule } };

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: {
      "prisma-n1": prismaN1Plugin,
    },
    rules: {
      "prisma-n1/no-n1-loop": "error",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

