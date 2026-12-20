import { format, resolveConfig } from 'prettier';

export async function serializePinData(entity: unknown, targetPath: string): Promise<string> {
	const source = `${JSON.stringify([{ json: entity }], null, '\t')}\n`;
	const config = await resolveConfig(targetPath);
	return format(source, { ...config, filepath: targetPath });
}
