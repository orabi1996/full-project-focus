import { describe, expect, it, vi } from "vitest";

const { createWorker } = vi.hoisted(() => ({ createWorker: vi.fn() }));
vi.mock("tesseract.js", () => ({ createWorker }));

import { performEmployeeOCR } from "@/lib/ai/ocr-employee-extractor";

describe("employee document recognition", () => {
  it("propagates recognition failure and disposes of the worker", async () => {
    const error = new Error("Unreadable image");
    const terminate = vi.fn().mockResolvedValue(undefined);
    createWorker.mockResolvedValueOnce({
      recognize: vi.fn().mockRejectedValue(error),
      terminate,
    });

    await expect(performEmployeeOCR(new Blob())).rejects.toBe(error);
    expect(terminate).toHaveBeenCalledOnce();
  });

  it("rejects blank recognition rather than generating an employee draft", async () => {
    const terminate = vi.fn().mockResolvedValue(undefined);
    createWorker.mockResolvedValueOnce({
      recognize: vi.fn().mockResolvedValue({ data: { text: "  ", confidence: 0 } }),
      terminate,
    });

    await expect(performEmployeeOCR(new Blob())).rejects.toThrow("no readable text");
    expect(terminate).toHaveBeenCalledOnce();
  });
  it("leaves fields absent from a partially readable document empty", async () => {
    const terminate = vi.fn().mockResolvedValue(undefined);
    createWorker.mockResolvedValueOnce({
      recognize: vi.fn().mockResolvedValue({
        data: { text: "Name: Sample Employee\nBasic salary: 0\nDepartment:\nPhone: 0500000000", confidence: 80 },
      }),
      terminate,
    });

    const { fields } = await performEmployeeOCR(new Blob());

    expect(fields).toEqual(expect.arrayContaining([
      { label: "الاسم", value: "Sample Employee" },
      { label: "الراتب الأساسي", value: "0" },
      { label: "القسم", value: "" },
      { label: "الجوال", value: "0500000000" },
      { label: "رقم الهوية أو الإقامة", value: "" },
      { label: "بدل السكن", value: "" },
    ]));
    expect(terminate).toHaveBeenCalledOnce();
  });
});
