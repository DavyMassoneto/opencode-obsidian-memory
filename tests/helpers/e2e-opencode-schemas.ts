import Type from "typebox"

export const PluginInfoSchema = Type.Object({
  id: Type.Optional(Type.String()),
  source: Type.Object({ type: Type.String(), path: Type.Optional(Type.String()) }),
  features: Type.Object({ server: Type.Boolean() }),
  state: Type.Object({ status: Type.String() }),
})

export const PluginListSchema = Type.Object({ data: Type.Array(PluginInfoSchema) })

export const EventSchema = Type.Object({
  id: Type.String(),
  type: Type.String(),
  data: Type.Object(
    { sessionID: Type.Optional(Type.String()), inboxID: Type.Optional(Type.String()) },
    { additionalProperties: true },
  ),
})

export const SessionCreateSchema = Type.Object({
  data: Type.Object({ id: Type.String() }, { additionalProperties: true }),
})

export const PromptAdmissionSchema = Type.Object({
  data: Type.Object({ id: Type.String(), type: Type.Literal("user") }, { additionalProperties: true }),
})

export const FormFieldSchema = Type.Object(
  {
    key: Type.String(),
    title: Type.Optional(Type.String()),
    options: Type.Optional(Type.Array(Type.Object({ value: Type.String() }))),
  },
  { additionalProperties: true },
)

export const FormInfoSchema = Type.Object(
  { id: Type.String(), fields: Type.Array(FormFieldSchema) },
  { additionalProperties: true },
)

export const FormListSchema = Type.Object({ data: Type.Array(FormInfoSchema) })

export const SessionMessageSchema = Type.Object(
  { type: Type.String(), id: Type.String() },
  { additionalProperties: true },
)

export const TextPartSchema = Type.Object(
  { type: Type.Literal("text"), text: Type.String() },
  { additionalProperties: true },
)

export const InnerToolCallSchema = Type.Object(
  { tool: Type.String(), status: Type.String() },
  { additionalProperties: true },
)

export const ToolPartSchema = Type.Object(
  {
    type: Type.Literal("tool"),
    id: Type.String(),
    name: Type.String(),
    state: Type.Object(
      {
        status: Type.String(),
        input: Type.Optional(Type.Object({}, { additionalProperties: true })),
        content: Type.Optional(
          Type.Array(
            Type.Object({ type: Type.String(), text: Type.Optional(Type.String()) }, { additionalProperties: true }),
          ),
        ),
        error: Type.Optional(Type.Object({ message: Type.String() }, { additionalProperties: true })),
        metadata: Type.Optional(
          Type.Object(
            {
              toolCalls: Type.Optional(Type.Array(InnerToolCallSchema)),
              vault: Type.Optional(Type.String()),
              path: Type.Optional(Type.String()),
            },
            { additionalProperties: true },
          ),
        ),
      },
      { additionalProperties: true },
    ),
  },
  { additionalProperties: true },
)

export const ToolErrorEnvelopeSchema = Type.Object(
  { error: Type.Object({ message: Type.String() }, { additionalProperties: true }) },
  { additionalProperties: true },
)

export const ToolContentEnvelopeSchema = Type.Object(
  {
    content: Type.Array(
      Type.Object({ type: Type.String(), text: Type.Optional(Type.String()) }, { additionalProperties: true }),
    ),
  },
  { additionalProperties: true },
)

export const AssistantMessageSchema = Type.Object(
  {
    type: Type.Literal("assistant"),
    id: Type.String(),
    content: Type.Array(Type.Object({ type: Type.String() }, { additionalProperties: true })),
  },
  { additionalProperties: true },
)

export const SessionMessagesSchema = Type.Object(
  {
    data: Type.Array(SessionMessageSchema),
    cursor: Type.Object(
      { previous: Type.Union([Type.String(), Type.Null()]), next: Type.Union([Type.String(), Type.Null()]) },
      { additionalProperties: true },
    ),
  },
  { additionalProperties: true },
)

export const StoredCredentialSchema = Type.Object(
  { type: Type.String(), key: Type.Optional(Type.String()) },
  { additionalProperties: true },
)

export const ChatCompletionSchema = Type.Object(
  {
    choices: Type.Array(
      Type.Object(
        { message: Type.Object({ content: Type.Optional(Type.String()) }, { additionalProperties: true }) },
        { additionalProperties: true },
      ),
    ),
  },
  { additionalProperties: true },
)

export const OmnirouteProviderConfigSchema = Type.Object(
  {
    settings: Type.Optional(Type.Object({ baseURL: Type.Optional(Type.String()) }, { additionalProperties: true })),
  },
  { additionalProperties: true },
)

export const UserConfigSchema = Type.Object(
  {
    providers: Type.Optional(
      Type.Object({ omniroute: Type.Optional(OmnirouteProviderConfigSchema) }, { additionalProperties: true }),
    ),
  },
  { additionalProperties: true },
)
