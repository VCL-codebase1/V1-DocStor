import ts from 'typescript';

// Work from the public, awaited controller type. TypeScript is used only during
// generation, so the deployed API never needs compiler or source-file access.
export function responseSchemas(checker) {
  const schemas = {};
  const models = new Map();
  const F = ts.TypeFlags;
  function convert(t, field = '') {
    if (t.flags & F.Any) throw Error('Untyped response field ' + field);
    if (t.flags & F.Unknown) return {};
    if (t.isUnion()) {
      const parts = t.types.filter((x) => !(x.flags & (F.Null | F.Undefined)));
      const nullable = t.types.some((x) => x.flags & F.Null);
      let schema;
      if (parts.length === 1) schema = convert(parts[0], field);
      else if (parts.every((x) => x.isStringLiteral()))
        schema = { type: 'string', enum: parts.map((x) => x.value).sort() };
      else if (parts.every((x) => x.flags & F.BooleanLiteral)) schema = { type: 'boolean' };
      else schema = { anyOf: parts.map((x) => convert(x, field)) };
      if (!nullable) return schema;
      if (schema.type)
        return {
          ...schema,
          nullable: true,
          ...(schema.enum ? { enum: [...schema.enum, null] } : {}),
        };
      return { anyOf: [schema, { type: 'string', nullable: true, enum: [null] }] };
    }
    if (t.flags & F.Null) return { type: 'string', nullable: true, enum: [null] };
    if (t.flags & F.StringLike) {
      const format =
        /^(id|.*Id)$/.test(field) && !['targetEntityId', 'correlationId'].includes(field)
          ? 'uuid'
          : /At$|^timestamp$/.test(field)
            ? 'date-time'
            : /email$/i.test(field)
              ? 'email'
              : undefined;
      return { type: 'string', format, ...(t.isStringLiteral() ? { enum: [t.value] } : {}) };
    }
    if (t.flags & F.NumberLike) return { type: 'number' };
    if (t.flags & F.BooleanLike) return { type: 'boolean' };
    if (checker.isTupleType(t)) {
      const items = checker.getTypeArguments(t);
      return {
        type: 'array',
        items: { anyOf: items.map((part) => convert(part)) },
        minItems: items.length,
        maxItems: items.length,
      };
    }
    if (checker.isArrayType(t))
      return { type: 'array', items: convert(checker.getTypeArguments(t)[0]) };
    if (t.getCallSignatures().length) throw Error('Non-JSON member ' + field);
    const name = t.aliasSymbol?.name ?? t.getSymbol()?.name;
    if (name === 'Date') return { type: 'string', format: 'date-time' };
    const index = t.getStringIndexType();
    if (index) return { type: 'object', additionalProperties: convert(index) };
    if (!t.isClassOrInterface() && !(t.flags & (F.Object | F.Intersection)))
      throw Error('Unsupported ' + checker.typeToString(t));
    if (name && !name.startsWith('__') && !['Record', 'Omit', 'Pick', 'Partial'].includes(name)) {
      const model =
        name === 'PaginatedResponse'
          ? checker.typeToString(checker.getTypeArguments(t)[0]) + 'Page'
          : name;
      if (!/^\w+$/.test(model)) throw Error('Invalid model name ' + model);
      if (!models.has(model)) {
        models.set(model, t);
        schemas[model] = object(t);
      } else if (
        models.get(model) !== t &&
        checker.typeToString(models.get(model)) !== checker.typeToString(t)
      )
        throw Error('Duplicate model ' + model);
      return { $ref: '#/components/schemas/' + model };
    }
    return object(t);
  }
  function object(t) {
    const properties = {},
      required = [];
    for (const symbol of t.getProperties()) {
      const type = checker.getTypeOfSymbol(symbol);
      if (type.flags & F.Undefined) continue;
      properties[symbol.name] = convert(type, symbol.name);
      if (
        !(symbol.flags & ts.SymbolFlags.Optional) &&
        !type.types?.some((x) => x.flags & F.Undefined)
      )
        required.push(symbol.name);
    }
    return { type: 'object', properties, ...(required.length ? { required } : {}) };
  }
  return { schemas, convert };
}
