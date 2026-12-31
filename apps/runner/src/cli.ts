#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { openAsBlob } from 'node:fs';
import { join } from 'node:path';
import { maxVideoBytes } from '@trace/bridge';
import { createT3Driver } from './agent.js';
import { Capture } from './capture.js';
import { configPath, loadConfig, statePath, writePrivate, type RunnerConfig } from './config.js';
import { Connection } from './connection.js';
import { guardFile, guardSettings, refuse, type ToolCall } from './guard.js';
import { projectIcon } from './icon.js';
import { Journal } from './journal.js';
import { clip, picture, stills } from './media.js';
import { MemoryStore } from './memory.js';
import { enableProject, findCandidates } from './projects.js';
import { readWithClaude } from './reader.js';
import { placeRules, type Page } from './rules.js';
import { Runner } from './runner.js';
import { Threads } from './threads.js';

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

async function run() {
  const config = await loadConfig();
  // Written on every start, so General never runs with older or missing limits.
  for (const project of Object.values(config.projects))
    if (project.desk)
      await writePrivate(
        guardFile(project.path),
        `${JSON.stringify(guardSettings(process.execPath, process.argv[1]!), null, 2)}\n`,
      );
  const journal = new Journal(join(statePath(), 'journal.json'));
  await journal.load();
  const threads = new Threads(join(statePath(), 'threads.json'));
  await threads.load();
  let candidates = [...(await findCandidates(config)).keys()].sort();
  const driver = createT3Driver();
  const store = config.memory && new MemoryStore(config.memory.folder);
  /** Tells agents in the projects' own folders where the memory is. */
  const rules = async () => {
    const folders = new Map<string, Page[]>();
    for (const [name, project] of Object.entries(config.projects)) {
      const page = store?.page(name);
      if (project.desk || project.private || !page || !existsSync(page)) continue;
      for (const folder of new Set([project.path, ...(project.folders ?? [])]))
        folders.set(folder, [...(folders.get(folder) ?? []), { name, scope: project.scope, page }]);
    }
    for (const [folder, pages] of folders)
      if (await placeRules(folder, pages))
        log(`memory rules written for ${pages.length} project(s)`);
  };
  const capture =
    store &&
    new Capture({
      config,
      store,
      statePath: join(statePath(), 'memory.json'),
      talk: driver.talk,
      read: (subjects, rounds) =>
        readWithClaude(subjects, rounds, {
          folder: join(statePath(), 'reader'),
          model: config.memory!.model,
        }),
      send: async (memory) => {
        const icon = await projectIcon(config.projects[memory.project]!, config.ffmpeg);
        const response = await fetch(new URL(`/memory/${memory.project}`, config.relayUrl), {
          method: 'PUT',
          headers: {
            authorization: `Bearer ${config.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ ...memory, ...(icon ? { icon } : {}) }),
          signal: AbortSignal.timeout(60_000),
        });
        if (!response.ok) throw new Error(`the relay refused it (${response.status})`);
        await rules().catch((error: unknown) =>
          log(`memory rules: ${error instanceof Error ? error.message : ''}`),
        );
      },
      started: () => threads.all(),
      log,
    });
  await capture?.load();
  const runner = new Runner({
    config,
    driver,
    memory: (project) => {
      const page = store?.page(project);
      return page && existsSync(page) ? page : null;
    },
    journal,
    threads,
    emit: (message) => {
      log(`${message.type}${'taskId' in message ? ` task ${message.taskId}` : ''}`);
      connection.send(message);
    },
    download: async (taskId, index) => {
      const response = await fetch(new URL(`/files/${taskId}/${index}`, config.relayUrl), {
        headers: { authorization: `Bearer ${config.token}` },
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(`Attachment could not be downloaded (${response.status})`);
      return new Uint8Array(await response.arrayBuffer());
    },
    filesRoot: join(statePath(), 'files'),
    stills: (path, count) => stills(path, { ffmpeg: config.ffmpeg, count }),
    picture: (path) => picture(path, config.ffmpeg),
    clip: (path, target) => clip(path, target, { ffmpeg: config.ffmpeg, maxBytes: maxVideoBytes }),
    uploadClip: async (taskId, place, { path, width, height, seconds }, caption) => {
      const url = new URL(`/clips/${taskId}/${place}`, config.relayUrl);
      url.search = new URLSearchParams({
        ...{ width: String(width), height: String(height), seconds: String(seconds) },
        caption,
      }).toString();
      const response = await fetch(url, {
        method: 'PUT',
        headers: { authorization: `Bearer ${config.token}`, 'content-type': 'video/mp4' },
        body: await openAsBlob(path),
        signal: AbortSignal.timeout(15 * 60_000),
      });
      // 409: it is in the topic already, from a try whose answer got lost.
      if (response.ok || response.status === 409) return true;
      if (response.status === 413 || response.status === 422) {
        log(`task ${taskId}: Telegram refused a video: ${(await response.text()).slice(0, 200)}`);
        return false;
      }
      throw new Error(`A video could not be sent (${response.status})`);
    },
    hidden: (path) =>
      refuse({ tool_name: 'Read', tool_input: { file_path: path } }, limits(config)),
    upload: async (taskId, place, data) => {
      const response = await fetch(new URL(`/shots/${taskId}/${place}`, config.relayUrl), {
        method: 'PUT',
        headers: { authorization: `Bearer ${config.token}`, 'content-type': 'image/jpeg' },
        body: data as Uint8Array<ArrayBuffer>,
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(`A picture could not be uploaded (${response.status})`);
    },
    log,
  });
  const connection = new Connection(config, {
    candidates: () => candidates,
    open: () => runner.resend(),
    message: (message) => {
      const work =
        message.type === 'task'
          ? runner.accept(message.task)
          : message.type === 'ack'
            ? runner.acknowledged(message.taskId)
            : message.type === 'stop'
              ? runner.stop(message.taskId)
              : message.type === 'direction'
                ? (capture?.directed(message.direction) ?? Promise.resolve())
                : enable(message.name);
      work.catch((error: unknown) => log(`error: ${error instanceof Error ? error.message : ''}`));
    },
    log,
  });
  const enable = async (name: string) => {
    log(`enable project ${name}: ${(await enableProject(config, name)) ? 'done' : 'not found'}`);
    candidates = [...(await findCandidates(config)).keys()].sort();
    connection.send({ type: 'projects', projects: Object.keys(config.projects), candidates });
  };
  connection.open();
  if (capture) {
    const look = () =>
      capture
        .look()
        .catch((error: unknown) => log(`memory: ${error instanceof Error ? error.message : ''}`));
    // Also brings changed logos and rules along.
    setTimeout(() => void capture.resend().then(look, look), 20_000);
    setInterval(look, 2 * 60_000);
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => {
      connection.close();
      process.exit(0);
    });
}

/** What General may look at. */
function limits(config: RunnerConfig) {
  const projects = Object.values(config.projects);
  return {
    cwd: projects.find((project) => project.desk)?.path ?? process.cwd(),
    roots: [
      ...projects.flatMap((project) =>
        project.desk || project.private ? [] : [project.path, ...(project.folders ?? [])],
      ),
      join(statePath(), 'files'),
      ...(config.memory ? [config.memory.folder] : []),
    ],
  };
}

/** Asked by the agent app before every tool call in General. Anything unexpected is a no. */
async function guard() {
  let input = '';
  for await (const chunk of process.stdin) input += String(chunk);
  const reason = refuse(JSON.parse(input) as ToolCall, limits(await loadConfig()));
  if (reason)
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      }),
    );
}

async function pair(project: string | undefined) {
  const config = await loadConfig();
  if (!project || !config.projects[project])
    throw new Error(`Choose a project: ${Object.keys(config.projects).join(', ')}`);
  const response = await fetch(new URL('/pair', config.relayUrl), {
    method: 'POST',
    headers: { authorization: `Bearer ${config.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ project }),
  });
  if (!response.ok) throw new Error(`The relay refused (${response.status})`);
  const { code } = (await response.json()) as { code: string };
  console.log(`Send this in the Telegram group within 24 hours:\n/pair ${code}`);
}

const [command, argument] = process.argv.slice(2);
try {
  if (command === 'run') await run();
  else if (command === 'pair') await pair(argument);
  else if (command === 'guard') await guard();
  else
    console.log(
      `trace-runner run              connect this machine to TRACE\ntrace-runner pair <project>   get a code that connects a Telegram group\n\nConfig: ${configPath()}`,
    );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
