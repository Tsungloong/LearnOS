import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { JSDOM } from "jsdom";
import {
  EDUCATION_BROWSER_CONTRACT,
  EDUCATION_BROWSER_CONTRACT_ELEMENT_ID,
  EDUCATION_ERROR_CODE,
  educationErrorText,
  readEducationErrorCode,
} from "../shared/education-contract.ts";
import {
  parseEducationAssessmentsResponse,
  parseEducationCourseBuildResponse,
  parseEducationCourseDetailResponse,
  parseEducationCourseListResponse,
  parseEducationPathsResponse,
  parseEducationResourcePacksResponse,
  parseEducationSidecarResponse,
  toSidecarObservationViewModels,
} from "../desktop/src/react/hooks/education-response-parser.ts";
import { toEducationApiError } from "../desktop/src/react/hooks/use-education-api.ts";
import registerEducationAssessmentRoutes from "../plugins/education-core/routes/assessments.ts";
import registerCourseWorkspaceRoutes from "../plugins/education-core/routes/course-workspace.ts";
import registerEducationPage from "../plugins/education-core/routes/page.ts";
import registerEducationPathRoutes from "../plugins/education-core/routes/paths.ts";
import registerEducationResourcePackRoutes from "../plugins/education-core/routes/resource-packs.ts";
import registerEducationSidecarRoutes from "../plugins/education-core/routes/sidecar.ts";

const BROWSER_ADAPTER = fs.readFileSync(
  path.resolve("plugins", "education-core", "assets", "education-contract-browser.js"),
  "utf-8",
);

async function pageContractDom(search = "") {
  const app = new Hono();
  registerEducationPage(app, { pluginId: "education-core" });
  const response = await app.request(`http://plugin/page${search}`);
  expect(response.status).toBe(200);
  const html = await response.text();
  const dom = new JSDOM(html, {
    url: `http://localhost/api/plugins/education-core/page${search}`,
    runScripts: "dangerously",
  });
  dom.window.eval(BROWSER_ADAPTER);
  return { dom, html, contract: (dom.window as any).LearnOSEducationContract };
}

function expectContractParity(
  responseName: string,
  payload: unknown,
  desktopParser: (value: unknown) => unknown,
  browserContract: any,
) {
  expect(browserContract.parseResponse(responseName, payload)).toEqual(desktopParser(payload));
}

function expectBothContractInvalid(
  desktopParser: () => unknown,
  browserParser: () => unknown,
) {
  for (const parser of [desktopParser, browserParser]) {
    let thrown: any = null;
    try {
      parser();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeTruthy();
    expect(thrown.code).toBe(EDUCATION_ERROR_CODE.CONTRACT_INVALID_RESPONSE);
  }
}

async function json(response: Response) {
  return response.json() as Promise<any>;
}

describe("education shared contract integration", () => {
  it("parses real route payloads identically in desktop and browser adapters", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-education-contract-"));
    const { dom, contract } = await pageContractDom();
    try {
      const app = new Hono();
      const ctx = {
        pluginId: "education-core",
        dataDir,
        log: { warn() {} },
      };
      registerEducationPathRoutes(app, ctx);
      registerEducationAssessmentRoutes(app, ctx);
      registerEducationResourcePackRoutes(app, ctx);
      registerEducationSidecarRoutes(app, ctx);
      registerCourseWorkspaceRoutes(app, ctx);

      const paths = await json(await app.request("http://plugin/paths?studentId=self"));
      const assessments = await json(await app.request("http://plugin/assessments?studentId=self"));
      const resourcePacks = await json(await app.request("http://plugin/resource-packs?studentId=self"));

      expectContractParity("paths", paths, parseEducationPathsResponse, contract);
      expectContractParity("assessments", assessments, parseEducationAssessmentsResponse, contract);
      expectContractParity("resourcePacks", resourcePacks, parseEducationResourcePacksResponse, contract);

      const sidecarMutationResponse = await app.request("http://plugin/sidecar/state", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentId: "self",
          topic: "TypeScript 泛型",
          resourceGateMode: "strict_review",
          triggerSource: "contract_integration",
          triggerReasons: ["验证共享教育契约。"],
        }),
      });
      expect(sidecarMutationResponse.status).toBe(200);
      const sidecarMutation = await json(sidecarMutationResponse);
      expectContractParity("sidecar", sidecarMutation, parseEducationSidecarResponse, contract);

      const sidecar = await json(await app.request("http://plugin/sidecar?studentId=self"));
      expectContractParity("sidecar", sidecar, parseEducationSidecarResponse, contract);
      const observations = toSidecarObservationViewModels(sidecar);
      expect(observations[0]).toMatchObject({
        summary: "教育工作台控制项已更新。",
        triggerSource: "workbench_state",
      });

      const createRequest = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          manifest: {
            courseId: "contract-course",
            title: "契约课程",
            chapters: [{ id: "chapter-1", title: "第一章", objectives: ["验证契约"], prerequisites: [] }],
          },
          files: [
            { path: "chapters/chapter-1/lecture.md", content: "# 第一章\n用于验证课程构建契约。" },
          ],
        }),
      };
      const createResponse = await app.request("http://plugin/course-workspace/courses", createRequest);
      expect(createResponse.status).toBe(200);

      const courseList = await json(await app.request("http://plugin/course-workspace/courses"));
      const courseDetail = await json(await app.request("http://plugin/course-workspace/courses/contract-course"));
      expectContractParity("courseList", courseList, parseEducationCourseListResponse, contract);
      expectContractParity("courseDetail", courseDetail, parseEducationCourseDetailResponse, contract);

      const buildResponse = await app.request("http://plugin/course-workspace/courses/contract-course/build", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      expect(buildResponse.status).toBe(200);
      const courseBuild = await json(buildResponse);
      expectContractParity("courseBuild", courseBuild, parseEducationCourseBuildResponse, contract);

      const firstItem = courseBuild.build.items[0];
      expect(firstItem).toBeTruthy();
      const reviewResponse = await app.request(
        `http://plugin/course-workspace/courses/contract-course/builds/${encodeURIComponent(courseBuild.build.buildId)}/items/${encodeURIComponent(firstItem.itemId)}/review`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ decision: "approve" }),
        },
      );
      expect(reviewResponse.status).toBe(200);
      const reviewedBuild = await json(reviewResponse);
      expect(reviewedBuild.courseId).toBe("contract-course");
      expectContractParity("courseBuild", reviewedBuild, parseEducationCourseBuildResponse, contract);

      const conflictResponse = await app.request("http://plugin/course-workspace/courses", createRequest);
      expect(conflictResponse.status).toBe(409);
      const conflict = await json(conflictResponse);
      expect(readEducationErrorCode(conflict)).toBe(EDUCATION_ERROR_CODE.COURSE_EXISTS);
      expect(contract.readErrorCode(conflict)).toBe(readEducationErrorCode(conflict));
      expect(contract.errorText(conflict)).toBe(educationErrorText(conflict));
      const desktopApiError = toEducationApiError(conflict, conflictResponse.status);
      expect(desktopApiError).toMatchObject({
        code: EDUCATION_ERROR_CODE.COURSE_EXISTS,
        status: 409,
        message: educationErrorText(conflict),
      });
      expect(desktopApiError.message).toBe(contract.errorText(conflict));

      const { items: pathItems, ...pathRest } = paths;
      const pathDrift = { ...pathRest, paths: pathItems };
      expectBothContractInvalid(
        () => parseEducationPathsResponse(pathDrift),
        () => contract.parseResponse("paths", pathDrift),
      );

      const { events, ...sidecarStateRest } = sidecar.state;
      const sidecarDrift = { ...sidecar, state: { ...sidecarStateRest, observations: events } };
      expectBothContractInvalid(
        () => parseEducationSidecarResponse(sidecarDrift),
        () => contract.parseResponse("sidecar", sidecarDrift),
      );

      const { courses, ...courseListRest } = courseList;
      const courseListDrift = { ...courseListRest, items: courses };
      expectBothContractInvalid(
        () => parseEducationCourseListResponse(courseListDrift),
        () => contract.parseResponse("courseList", courseListDrift),
      );
    } finally {
      dom.window.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("injects the exact browser contract before the adapter and page script", async () => {
    const search = "?token=contract-token&pluginSurfaceSession=surface-1&sessionPath=%2Fsessions%2Fcontract.jsonl";
    const { dom } = await pageContractDom(search);
    try {
      const contractElement = dom.window.document.getElementById(EDUCATION_BROWSER_CONTRACT_ELEMENT_ID);
      expect(contractElement).toBeTruthy();
      expect(JSON.parse(contractElement?.textContent || "null")).toEqual(EDUCATION_BROWSER_CONTRACT);

      const scripts = Array.from(
        dom.window.document.querySelectorAll("script"),
      ) as HTMLScriptElement[];
      const contractIndex = scripts.findIndex((script) => script.id === EDUCATION_BROWSER_CONTRACT_ELEMENT_ID);
      const adapterIndex = scripts.findIndex((script) => script.src.includes("education-contract-browser.js"));
      const pageIndex = scripts.findIndex((script) => script.src.includes("education-page.js"));
      expect(contractIndex).toBeGreaterThanOrEqual(0);
      expect(adapterIndex).toBeGreaterThan(contractIndex);
      expect(pageIndex).toBeGreaterThan(adapterIndex);

      const adapterUrl = new URL(scripts[adapterIndex].src);
      const pageUrl = new URL(scripts[pageIndex].src);
      expect(adapterUrl.search).toBe(pageUrl.search);
      expect(adapterUrl.searchParams.get("token")).toBe("contract-token");
      expect(adapterUrl.searchParams.get("pluginSurfaceSession")).toBe("surface-1");
      expect(adapterUrl.searchParams.get("sessionPath")).toBe("/sessions/contract.jsonl");
    } finally {
      dom.window.close();
    }
  });
});
