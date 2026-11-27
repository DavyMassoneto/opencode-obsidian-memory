import { isLoopbackEndpoint } from "#src/domain/decision-model"
import { ConfigFieldObservationSchema } from "./schemas.ts"
import type {
  ConfigDocumentInspection,
  ConfigFieldObservation,
  ConfigFields,
  ConfigObservationRule,
  ConfigRuleSelection,
  DecisionFields,
  EmbeddingFields,
} from "./types.ts"

export function configObservationRules(projectCount: number): ConfigObservationRule[] {
  const rules: ConfigObservationRule[] = []
  for (const schema of ConfigFieldObservationSchema.anyOf) {
    const field = schema.properties.field.const
    if (field.startsWith("/projects/")) {
      for (let index = 0; index < projectCount; index++) {
        rules.push({ field, index, path: field.replace("/projects/", `/projects/${index}/`) })
      }
    } else rules.push({ field, index: 0, path: field })
  }
  return rules
}

export function configRuleSelection(projectCount: number, observations: ConfigFieldObservation[]): ConfigRuleSelection {
  const selection: ConfigRuleSelection = { projectCount, embeddings: null, decisionModel: null }
  for (const observation of observations) {
    if (observation.field === "/embeddings/provider") selection.embeddings = observation.value
    if (observation.field === "/decisionModel/provider") selection.decisionModel = observation.value
  }
  return selection
}

export function observedConfigFields(inspection: ConfigDocumentInspection): ConfigFields {
  const fields: ConfigFields = {
    global: {},
    projects: Array.from({ length: inspection.projectCount }, () => ({})),
    limits: {},
    context: {},
    observer: { model: {} },
    compaction: {},
    consolidator: { model: {} },
    memoryAgent: { model: {} },
    embeddings: observedEmbeddingFields(inspection.observations),
    decisionModel: observedDecisionFields(inspection.observations),
  }
  for (const observation of inspection.observations) {
    retainRegistrationField(fields, observation)
    retainSettingField(fields, observation)
  }
  return fields
}

function retainRegistrationField(fields: ConfigFields, observation: ConfigFieldObservation): void {
  if (observation.field === "/global/vault") fields.global.vault = observation.value
  const project = fields.projects[observation.index]
  if (!project) return
  if (observation.field === "/projects/name") project.name = observation.value
  if (observation.field === "/projects/folder") project.folder = observation.value
  if (observation.field === "/projects/vault") project.vault = observation.value
}

function retainSettingField(fields: ConfigFields, observation: ConfigFieldObservation): void {
  if (observation.field === "/limits/maxBodyChars") fields.limits.maxBodyChars = observation.value
  if (observation.field === "/limits/maxStatementChars") fields.limits.maxStatementChars = observation.value
  if (observation.field === "/context/budgetChars") fields.context.budgetChars = observation.value
  retainCycleField(fields, observation)
  if (observation.field === "/memoryAgent/model/provider") fields.memoryAgent.model.provider = observation.value
  if (observation.field === "/memoryAgent/model/id") fields.memoryAgent.model.id = observation.value
}

function retainCycleField(fields: ConfigFields, observation: ConfigFieldObservation): void {
  if (observation.field === "/observer/model/provider") fields.observer.model.provider = observation.value
  if (observation.field === "/observer/model/id") fields.observer.model.id = observation.value
  if (observation.field === "/observer/thinking") fields.observer.thinking = observation.value
  if (observation.field === "/observer/chunkTokens") fields.observer.chunkTokens = observation.value
  if (observation.field === "/observer/concurrency") fields.observer.concurrency = observation.value
  if (observation.field === "/compaction/atContextTokens") fields.compaction.atContextTokens = observation.value
  if (observation.field === "/compaction/mapTokens") fields.compaction.mapTokens = observation.value
  retainConsolidatorField(fields, observation)
}

function retainConsolidatorField(fields: ConfigFields, observation: ConfigFieldObservation): void {
  if (observation.field === "/consolidator/model/provider") fields.consolidator.model.provider = observation.value
  if (observation.field === "/consolidator/model/id") fields.consolidator.model.id = observation.value
  if (observation.field === "/consolidator/thinking") fields.consolidator.thinking = observation.value
  if (observation.field === "/consolidator/atPoolTokens") fields.consolidator.atPoolTokens = observation.value
  if (observation.field === "/consolidator/poolTargetTokens") {
    fields.consolidator.poolTargetTokens = observation.value
  }
  if (observation.field === "/consolidator/journeyTokens") fields.consolidator.journeyTokens = observation.value
}

export function observedEmbeddingFields(observations: ConfigFieldObservation[]): EmbeddingFields {
  const fields: EmbeddingFields = {}
  for (const observation of observations) {
    if (observation.field === "/embeddings/provider") fields.provider = observation.value
    if (observation.field === "/embeddings/model") fields.model = observation.value
  }
  return fields
}

function retainThreshold(fields: DecisionFields, observation: ConfigFieldObservation): void {
  if (observation.field === "/decisionModel/gateThreshold") fields.gateThreshold = observation.value
  if (observation.field === "/decisionModel/relevanceThreshold") fields.relevanceThreshold = observation.value
}

export function observedDecisionFields(observations: ConfigFieldObservation[]): DecisionFields {
  const fields: DecisionFields = {}
  for (const observation of observations) {
    if (observation.field === "/decisionModel/provider") fields.provider = observation.value
    if (observation.field === "/decisionModel/model") fields.model = observation.value
    retainThreshold(fields, observation)
  }
  if (fields.provider === "typesafe") return fields
  for (const observation of observations) {
    if (observation.field === "/decisionModel/endpoint" && isLoopbackEndpoint(observation.value)) {
      fields.endpoint = observation.value
    }
    if (observation.field === "/decisionModel/maxTokens") fields.maxTokens = observation.value
    if (observation.field === "/decisionModel/headMaxTokens") fields.headMaxTokens = observation.value
  }
  return fields
}
