import { Schema } from "effect"

export const ClientHelloInput = Schema.Struct({
  client: Schema.Literals(["tui", "gui"]),
  instance: Schema.String,
  sessionID: Schema.String,
})

export const AnswerInput = Schema.Struct({
  requestID: Schema.String,
  value: Schema.Union([Schema.String, Schema.Boolean, Schema.Null]),
})

export const Acknowledged = Schema.Struct({ ok: Schema.Boolean })

export const AskEventInput = Schema.Struct({
  requestID: Schema.String,
  target: Schema.String,
  sessionID: Schema.String,
  kind: Schema.Literals(["select", "input", "confirm"]),
  title: Schema.String,
  message: Schema.String,
  options: Schema.Array(Schema.Struct({ value: Schema.String, title: Schema.String })),
})

export const NotifyEventInput = Schema.Struct({
  sessionID: Schema.String,
  message: Schema.String,
  level: Schema.Literals(["info", "warning", "error"]),
})

export const StatusEventInput = Schema.Struct({
  sessionID: Schema.String,
  text: Schema.NullOr(Schema.String),
})

export const QuestionToolAnswers = Schema.Struct({
  output: Schema.Struct({
    answers: Schema.Array(Schema.Array(Schema.String)),
  }),
})
