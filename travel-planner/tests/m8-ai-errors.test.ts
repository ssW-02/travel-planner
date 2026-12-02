import { describe, it, expect } from "vitest";
import { describeAiFailure } from "@/lib/ai/client";

describe("M8 · AI 报错翻译", () => {
  it("余额不足给出充值提示，而不是透出英文原文", () => {
    expect(
      describeAiFailure(
        '402 {"error":{"message":"Insufficient Balance","type":"insufficient_balance_error"}}'
      )
    ).toMatch(/余额不足/);
  });

  it("限流给出稍后重试提示", () => {
    expect(
      describeAiFailure("429 该模型当前访问量过大，请您稍后再试")
    ).toMatch(/繁忙/);
    expect(describeAiFailure("429 Too Many Requests")).toMatch(/繁忙/);
  });

  it("密钥无效与超时仍能识别", () => {
    expect(describeAiFailure("401 Unauthorized")).toMatch(/密钥/);
    expect(describeAiFailure("request timeout")).toMatch(/超时/);
  });

  it("无法识别的错误返回 null，由调用方保留原文", () => {
    expect(describeAiFailure("some unknown upstream error")).toBeNull();
  });
});
