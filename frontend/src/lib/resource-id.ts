const RESOURCE_ID = /^[a-f0-9]{32}$/;

export function isResourceId(value: string): boolean {
  return RESOURCE_ID.test(value);
}
