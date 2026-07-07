import { describe, expect, it } from "vitest";
import { getTeachingSpec, listTeachingSpecs } from "../plugins/education-core/lib/learnos-control/teaching-specs.ts";
import type { TeachingSpecId } from "../plugins/education-core/lib/learnos-control/types.ts";

describe("LearnOS teaching spec registry", () => {
  it("defines the P0 teaching behaviors with hard permissions", () => {
    const specs = listTeachingSpecs();
    const expectedIds: TeachingSpecId[] = [
      "turn_observation",
      "profile_candidate",
      "resource_offer",
      "resource_generation",
      "adversarial_review",
      "assessment_update",
      "path_adjustment",
      "misconception_probe",
    ];
    expect(specs.map((spec) => spec.id)).toEqual(expectedIds);

    expect(Object.fromEntries(expectedIds.map((id) => {
      const spec = getTeachingSpec(id);
      return [id, {
        mayWriteProfile: spec.mayWriteProfile,
        mayAdjustPath: spec.mayAdjustPath,
        mayOfferResources: spec.mayOfferResources,
        mayInvokeWorkflow: spec.mayInvokeWorkflow,
        frontendProjection: spec.frontendProjection,
      }];
    }))).toEqual({
      turn_observation: {
        mayWriteProfile: false,
        mayAdjustPath: false,
        mayOfferResources: false,
        mayInvokeWorkflow: false,
        frontendProjection: "bubble_observation",
      },
      profile_candidate: {
        mayWriteProfile: true,
        mayAdjustPath: false,
        mayOfferResources: false,
        mayInvokeWorkflow: false,
        frontendProjection: "profile_panel",
      },
      resource_offer: {
        mayWriteProfile: false,
        mayAdjustPath: false,
        mayOfferResources: true,
        mayInvokeWorkflow: false,
        frontendProjection: "resource_offer",
      },
      resource_generation: {
        mayWriteProfile: false,
        mayAdjustPath: false,
        mayOfferResources: true,
        mayInvokeWorkflow: true,
        frontendProjection: "resource_card",
      },
      adversarial_review: {
        mayWriteProfile: false,
        mayAdjustPath: false,
        mayOfferResources: false,
        mayInvokeWorkflow: true,
        frontendProjection: "review_drawer",
      },
      assessment_update: {
        mayWriteProfile: true,
        mayAdjustPath: false,
        mayOfferResources: false,
        mayInvokeWorkflow: false,
        frontendProjection: "assessment_panel",
      },
      path_adjustment: {
        mayWriteProfile: false,
        mayAdjustPath: true,
        mayOfferResources: false,
        mayInvokeWorkflow: false,
        frontendProjection: "path_panel",
      },
      misconception_probe: {
        mayWriteProfile: false,
        mayAdjustPath: false,
        mayOfferResources: false,
        mayInvokeWorkflow: false,
        frontendProjection: "probe_prompt",
      },
    });
  });
});
