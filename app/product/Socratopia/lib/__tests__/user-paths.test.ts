import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertInsideUserRoot,
  getUserPaths,
  getUserUploadPath,
} from "../user-paths";

const originalStorageRoot = process.env.PRODUCT_STORAGE_ROOT;

afterEach(() => {
  if (originalStorageRoot === undefined) {
    delete process.env.PRODUCT_STORAGE_ROOT;
  } else {
    process.env.PRODUCT_STORAGE_ROOT = originalStorageRoot;
  }
});

describe("user storage paths", () => {
  it("maps upload URLs into the user's uploads directory", () => {
    process.env.PRODUCT_STORAGE_ROOT = path.join(process.cwd(), "tmp-storage-test");

    const paths = getUserPaths("user-a");
    const avatarPath = getUserUploadPath("user-a", ["avatars", "avatar.png"]);

    expect(avatarPath).toBe(path.join(paths.uploads, "avatars", "avatar.png"));
  });

  it("rejects paths that escape the user's upload root", () => {
    process.env.PRODUCT_STORAGE_ROOT = path.join(process.cwd(), "tmp-storage-test");
    const paths = getUserPaths("user-a");

    expect(() => getUserUploadPath("user-a", ["..", "other-user", "secret.png"]))
      .toThrow(/escapes/i);
    expect(() => assertInsideUserRoot(paths.uploads, path.join(paths.uploads, "..", "secret.png")))
      .toThrow(/escapes/i);
  });
});
