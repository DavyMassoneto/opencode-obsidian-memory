import Type from "typebox"

export const FilePathInput = Type.Object({ path: Type.String() })

export const SearchInput = Type.Object({
  pattern: Type.String(),
  path: Type.Optional(Type.String()),
  include: Type.Optional(Type.String()),
})

export const GlobInput = Type.Object({
  pattern: Type.String(),
  path: Type.Optional(Type.String()),
})

export const ShellInput = Type.Object({ command: Type.String() })

export const PatchInput = Type.Object({ patchText: Type.String() })
