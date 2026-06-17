export const EDUCATION_PROFILE_UPDATED = "education.profile.updated";
export const EDUCATION_ASSESSMENT_DONE = "education.assessment.done";
export const EDUCATION_RESOURCE_PACK_READY = "education.resource_pack.ready";

export const EDUCATION_EVENT_TOPICS = [
  EDUCATION_PROFILE_UPDATED,
  EDUCATION_ASSESSMENT_DONE,
  EDUCATION_RESOURCE_PACK_READY,
];

const EDUCATION_EVENT_TOPIC_SET = new Set(EDUCATION_EVENT_TOPICS);

export function isEducationEventTopic(type: unknown) {
  return typeof type === "string" && EDUCATION_EVENT_TOPIC_SET.has(type);
}
