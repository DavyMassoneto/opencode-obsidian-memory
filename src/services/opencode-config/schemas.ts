import Type from "typebox"

export const CompactionFileSchema = Type.Object(
  {
    compaction: Type.Optional(
      Type.Object(
        {
          auto: Type.Optional(Type.Boolean()),
          keep: Type.Optional(
            Type.Object({ tokens: Type.Optional(Type.Integer({ minimum: 0 })) }, { additionalProperties: true }),
          ),
        },
        { additionalProperties: true },
      ),
    ),
  },
  { additionalProperties: true },
)
