export function rulePassed({ scoreDelta = 0, reasons = [], tags = [], riskFlags = [], metadata = {} } = {}) {
  return { passed: true, scoreDelta, reasons, tags, riskFlags, metadata };
}

export function ruleFailed({ scoreDelta = 0, reasons = [], tags = [], riskFlags = [], metadata = {} } = {}) {
  return { passed: false, scoreDelta, reasons, tags, riskFlags, metadata };
}
