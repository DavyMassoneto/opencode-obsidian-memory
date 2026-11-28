export const NO_DETAIL = "No further detail"

export const SOURCE_CALL = "capture"

export const DONT_FORGET_MARK = "don't forget"

export const SUBFOLDER_LINE = /^- \[\[(.+)\/index\|[^\]]*\]\]$/

export const NOTE_LINE = /^- \[\[([^|\]]+)\|([^\]]+)\]\] · ([a-z]+)(?: · (.*))?$/

export const CHANGED_SINCE_READ = "The note changed since it was read; read it again before changing it"

export const DIFFERENT_NOTE = "The note is not the one that was read (its id differs); read it again"

export const INTERRUPTED = "Capture was interrupted before it finished"

export const NOTE_REQUIRED = "This consolidation batch must end with at least one note written from it"

export const NOTE_REQUIRED_ATTEMPTS = 3
