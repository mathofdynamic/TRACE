#!/usr/bin/env node
import { join } from 'node:path';
import { createT3Driver } from './agent.js';
import { configPath, loadConfig, statePath } from './config.js';
import { Connection } from './connection.js';
import { Journal } from './journal.js';
import { enableProject, findCandidates } from './projects.js';
import { Runner } from './runner.js';
import { Threads } from './threads.js';

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

async function run() {
  const config = await loadConfig();
  const journal = new Journal(join(statePath(), 'journal.json'));
  await journal.load();
  const threads = new Threads(join(statePath(), 'threads.json'));
  await threads.load();
  let candidates = [...(await findCandidates(config)).keys()].sort();
  const runner = new Runner({
    config,
    driver: createT3Driver(),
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
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => {
      connection.close();
      process.exit(0);
    });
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
  else
    console.log(
      `trace-runner run              connect this machine to TRACE\ntrace-runner pair <project>   get a code that connects a Telegram group\n\nConfig: ${configPath()}`,
    );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
