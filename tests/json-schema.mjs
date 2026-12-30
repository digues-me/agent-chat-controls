// Minimal zero-dependency JSON Schema Draft 2020-12 validator covering all
// keywords used in schemas/*.schema.json. Throws on unsupported keywords so
// schema edits can never silently bypass validation.

const SUPPORTED_KEYWORDS = new Set([
  // Core & annotations
  "$schema",
  "$id",
  "$defs",
  "$ref",
  "title",
  "description",
  "$comment",
  "examples",
  "default",
  "format",
  // Assertions
  "type",
  "const",
  "enum",
  "required",
  "properties",
  "additionalProperties",
  "propertyNames",
  "minProperties",
  "maxProperties",
  "items",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minLength",
  "maxLength",
  "pattern",
  "minimum",
  "maximum",
  "allOf",
  "anyOf",
  "oneOf",
  "not",
  "if",
  "then",
  "else",
]);

function deepEqual(a, b) {
  // Draft 2020-12 §4.2.2: 0 and -0 are equal; NaN is not valid JSON.
  if (typeof a === "number" && typeof b === "number") return a === b;
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (typeof a === "object") {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

function matchesType(value, expected) {
  switch (expected) {
    case "null":
      return value === null;
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "array":
      return Array.isArray(value);
    case "object":
      return typeof value === "object" && value !== null && !Array.isArray(value);
    default:
      return false;
  }
}

function resolveRef(root, ref) {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) {
    throw new Error(`Unsupported $ref: ${ref}`);
  }
  const parts = ref.slice(2).split("/").map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));
  let cur = root;
  for (const part of parts) {
    if (cur === null || typeof cur !== "object" || !Object.prototype.hasOwnProperty.call(cur, part)) {
      throw new Error(`Unresolved $ref: ${ref}`);
    }
    cur = cur[part];
  }
  return cur;
}

function assertSupportedKeywords(schema, path) {
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) return;
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED_KEYWORDS.has(key)) {
      throw new Error(`Unsupported JSON Schema keyword "${key}" at ${path}`);
    }
  }
}

export function validateSchema(schema, value, rootSchema = schema, path = "$") {
  if (schema === true) return [];
  if (schema === false) return [`${path}: disallowed by false schema`];
  assertSupportedKeywords(schema, path);

  const errors = [];

  if (typeof schema.$ref === "string") {
    const target = resolveRef(rootSchema, schema.$ref);
    errors.push(...validateSchema(target, value, rootSchema, path));
  }

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      errors.push(`${path}: expected type ${types.join("|")}, got ${value === null ? "null" : Array.isArray(value) ? "array" : typeof value}`);
      return errors;
    }
  }

  if ("const" in schema && !deepEqual(value, schema.const)) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((candidate) => deepEqual(value, candidate))) {
    errors.push(`${path}: value ${JSON.stringify(value)} not in enum`);
  }

  if (typeof value === "string") {
    const codePoints = Array.from(value).length;
    if (typeof schema.minLength === "number" && codePoints < schema.minLength) {
      errors.push(`${path}: length ${codePoints} < minLength ${schema.minLength}`);
    }
    if (typeof schema.maxLength === "number" && codePoints > schema.maxLength) {
      errors.push(`${path}: length ${codePoints} > maxLength ${schema.maxLength}`);
    }
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern, "u").test(value)) {
      errors.push(`${path}: string does not match pattern ${schema.pattern}`);
    }
  }

  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      errors.push(`${path}: ${value} < minimum ${schema.minimum}`);
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      errors.push(`${path}: ${value} > maximum ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      errors.push(`${path}: items ${value.length} < minItems ${schema.minItems}`);
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      errors.push(`${path}: items ${value.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.uniqueItems === true) {
      for (let i = 0; i < value.length; i += 1) {
        for (let j = i + 1; j < value.length; j += 1) {
          if (deepEqual(value[i], value[j])) {
            errors.push(`${path}: duplicate item at [${i}] and [${j}]`);
            break;
          }
        }
      }
    }
    if (schema.items !== undefined) {
      for (let i = 0; i < value.length; i += 1) {
        errors.push(...validateSchema(schema.items, value[i], rootSchema, `${path}[${i}]`));
      }
    }
  }

  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const keys = Object.keys(value);
    if (typeof schema.minProperties === "number" && keys.length < schema.minProperties) {
      errors.push(`${path}: properties ${keys.length} < minProperties ${schema.minProperties}`);
    }
    if (typeof schema.maxProperties === "number" && keys.length > schema.maxProperties) {
      errors.push(`${path}: properties ${keys.length} > maxProperties ${schema.maxProperties}`);
    }
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
          errors.push(`${path}: missing required property "${key}"`);
        }
      }
    }
    if (schema.propertyNames !== undefined) {
      for (const key of keys) {
        errors.push(...validateSchema(schema.propertyNames, key, rootSchema, `${path}.<key:${key}>`));
      }
    }
    const props = schema.properties ?? {};
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        errors.push(...validateSchema(props[key], value[key], rootSchema, `${path}.${key}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}.${key}: additional property not allowed`);
      } else if (typeof schema.additionalProperties === "object" && schema.additionalProperties !== null) {
        errors.push(...validateSchema(schema.additionalProperties, value[key], rootSchema, `${path}.${key}`));
      }
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const sub of schema.allOf) {
      errors.push(...validateSchema(sub, value, rootSchema, path));
    }
  }

  if (Array.isArray(schema.anyOf)) {
    const passed = schema.anyOf.some((sub) => validateSchema(sub, value, rootSchema, path).length === 0);
    if (!passed) {
      errors.push(`${path}: failed anyOf`);
    }
  }

  if (Array.isArray(schema.oneOf)) {
    const matches = schema.oneOf.filter((sub) => validateSchema(sub, value, rootSchema, path).length === 0).length;
    if (matches !== 1) {
      errors.push(`${path}: expected exactly 1 oneOf match, got ${matches}`);
    }
  }

  if (schema.not !== undefined) {
    if (validateSchema(schema.not, value, rootSchema, path).length === 0) {
      errors.push(`${path}: unexpectedly matched "not" schema`);
    }
  }

  if (schema.if !== undefined) {
    const ifMatches = validateSchema(schema.if, value, rootSchema, path).length === 0;
    if (ifMatches && schema.then !== undefined) {
      errors.push(...validateSchema(schema.then, value, rootSchema, path));
    } else if (!ifMatches && schema.else !== undefined) {
      errors.push(...validateSchema(schema.else, value, rootSchema, path));
    }
  }

  return errors;
}
