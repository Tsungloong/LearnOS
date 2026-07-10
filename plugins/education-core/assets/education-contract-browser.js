(function installLearnOSEducationContract(global) {
  "use strict";

  const CONTRACT_ELEMENT_ID = "learnos-education-contract";
  const INVALID_RESPONSE_CODE = "EDUCATION_CONTRACT_INVALID_RESPONSE";
  const UNKNOWN_ERROR_CODE = "EDUCATION_UNKNOWN_ERROR";

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function fail(message, responseName, fieldPath) {
    const error = new Error(message);
    error.name = "LearnOSEducationContractError";
    error.code = INVALID_RESPONSE_CODE;
    error.responseName = responseName || "contract";
    error.fieldPath = fieldPath || "";
    throw error;
  }

  function readInjectedContract() {
    const element = global.document && global.document.getElementById(CONTRACT_ELEMENT_ID);
    if (!element) {
      fail("缺少 LearnOS 教育契约数据，页面无法安全初始化。", "contract", CONTRACT_ELEMENT_ID);
    }
    const source = String(element.textContent || "").trim();
    if (!source) {
      fail("LearnOS 教育契约数据为空，页面无法安全初始化。", "contract", CONTRACT_ELEMENT_ID);
    }
    let parsed;
    try {
      parsed = JSON.parse(source);
    } catch {
      fail("LearnOS 教育契约数据不是有效的 JSON。", "contract", CONTRACT_ELEMENT_ID);
    }
    if (
      !isRecord(parsed)
      || parsed.elementId !== CONTRACT_ELEMENT_ID
      || parsed.version !== 1
      || !isRecord(parsed.responses)
      || !Array.isArray(parsed.errorCodes)
      || !parsed.errorCodes.every((code) => typeof code === "string" && code.length > 0)
      || !parsed.errorCodes.includes(INVALID_RESPONSE_CODE)
      || !parsed.errorCodes.includes(UNKNOWN_ERROR_CODE)
      || !isRecord(parsed.errorLabelsZhCN)
      || !isRecord(parsed.labelsZhCN)
      || !isRecord(parsed.labelsZhCN.status)
      || typeof parsed.statusFallbackZhCN !== "string"
      || typeof parsed.errorFallbackZhCN !== "string"
    ) {
      fail("LearnOS 教育契约数据结构无效。", "contract", CONTRACT_ELEMENT_ID);
    }
    return parsed;
  }

  const contract = readInjectedContract();
  const errorCodes = new Set(contract.errorCodes);

  function valueAtPath(value, path) {
    let current = value;
    for (const segment of path) {
      if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, segment)) {
        return undefined;
      }
      current = current[segment];
    }
    return current;
  }

  function matchesRequirement(value, requirement) {
    switch (requirement.type) {
      case "array":
        return Array.isArray(value);
      case "boolean":
        return typeof value === "boolean";
      case "literal":
        return value === requirement.value;
      case "number":
        return typeof value === "number" && Number.isFinite(value);
      case "object":
        return isRecord(value);
      case "string":
        return typeof value === "string" && value.length > 0;
      default:
        return false;
    }
  }

  function responseShape(responseName) {
    const shape = contract.responses[responseName];
    if (!isRecord(shape) || !Array.isArray(shape.required)) {
      fail("没有登记这个教育响应类型。", responseName, "响应类型");
    }
    return shape;
  }

  function parseResponse(responseName, payload) {
    const shape = responseShape(responseName);
    if (!isRecord(payload)) {
      fail("教育响应应为对象。", responseName, "响应");
    }
    for (const requirement of shape.required) {
      if (
        !isRecord(requirement)
        || !Array.isArray(requirement.path)
        || !matchesRequirement(valueAtPath(payload, requirement.path), requirement)
      ) {
        const fieldPath = isRecord(requirement) && Array.isArray(requirement.path)
          ? requirement.path.join(".")
          : "字段约定";
        fail("教育响应字段不符合约定：" + fieldPath + "。", responseName, fieldPath);
      }
    }
    return payload;
  }

  function parseCollection(responseName, payload) {
    const shape = responseShape(responseName);
    if (!Array.isArray(shape.collectionPath)) {
      fail("这个教育响应没有登记集合字段。", responseName, "集合");
    }
    const parsed = parseResponse(responseName, payload);
    return valueAtPath(parsed, shape.collectionPath);
  }

  function parseValue(responseName, payload) {
    const shape = responseShape(responseName);
    if (!Array.isArray(shape.valuePath)) {
      fail("这个教育响应没有登记值字段。", responseName, "值");
    }
    const parsed = parseResponse(responseName, payload);
    return valueAtPath(parsed, shape.valuePath);
  }

  function knownErrorCode(value) {
    return typeof value === "string" && errorCodes.has(value);
  }

  function readErrorCode(body) {
    if (knownErrorCode(body)) return body;
    if (!isRecord(body)) return UNKNOWN_ERROR_CODE;
    if (isRecord(body.error) && knownErrorCode(body.error.code)) return body.error.code;
    if (knownErrorCode(body.code)) return body.code;
    if (knownErrorCode(body.error)) return body.error;
    return UNKNOWN_ERROR_CODE;
  }

  function errorText(body) {
    const code = readErrorCode(body);
    const label = contract.errorLabelsZhCN[code];
    return typeof label === "string" && label ? label : contract.errorFallbackZhCN;
  }

  function statusText(value) {
    const label = typeof value === "string" ? contract.labelsZhCN.status[value] : null;
    return typeof label === "string" && label ? label : contract.statusFallbackZhCN;
  }

  function label(group, value, fallback) {
    const labels = typeof group === "string" ? contract.labelsZhCN[group] : null;
    const text = isRecord(labels) && typeof value === "string" ? labels[value] : null;
    if (typeof text === "string" && text) return text;
    return typeof fallback === "string" && fallback ? fallback : contract.statusFallbackZhCN;
  }

  global.LearnOSEducationContract = Object.freeze({
    version: contract.version,
    elementId: CONTRACT_ELEMENT_ID,
    parseResponse,
    parseCollection,
    parseValue,
    readErrorCode,
    errorText,
    statusText,
    label,
  });
})(window);
