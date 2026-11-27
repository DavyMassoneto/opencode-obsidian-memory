import Type from "typebox"

export const TypesafeAnswerSchema = Type.Object({ typesafe: Type.Object({ model: Type.String({ minLength: 1 }) }) })
