export function assertSafeStudentId(studentId: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(studentId)) {
    throw new Error("studentId must be a safe path segment");
  }
  return studentId;
}

export function assertSafePathId(id: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) {
    throw new Error("pathId must be a safe path segment");
  }
  return id;
}

export function assertSafeAssessmentId(id: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) {
    throw new Error("assessmentId must be a safe path segment");
  }
  return id;
}

export function assertSafePackId(value: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)) {
    throw new Error("packId must be a safe path segment");
  }
  return value;
}

export function assertSafeSourceId(sourceId: string) {
  if (!/^src_[a-f0-9]{16,32}$/.test(sourceId)) {
    throw new Error("sourceId must be a safe source id");
  }
  return sourceId;
}
