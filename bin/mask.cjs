#!/usr/bin/env node
'use strict';
// Masks log files or standard input line by line and writes the result to standard output.
const fs = require('fs');
const readline = require('readline');
const { createMasker, getUpdateLogData } = require('../lib/index.js');

const HELP = `Usage: mask [options] [file ...]

Masks sensitive data in log files (or standard input) and prints the result.
Lines that are JSON objects or arrays are masked field by field, so sensitive
keys such as "password" are hidden too; other lines are masked as text.

Options:
  --detectors <list>  Comma-separated detectors or groups (e.g. IN,common,personal)
  --style <style>     partial (default), full, fixed or hash
  --salt <secret>     Secret for --style hash (or set MASK_HASH_SALT)
  --mask-char <c>     Character used in masks (default X)
  --legacy            Use getUpdateLogData instead of createMasker
  --text              Treat every line as text, even JSON lines
  -h, --help          Show this help

Examples:
  mask app.log > app.masked.log
  kubectl logs my-pod | npx @kevit/mask --detectors default,personal
`;

const fail = (message) => {
    process.stderr.write(`mask: ${message}\n`);
    process.exit(2);
};

const args = process.argv.slice(2);
const options = {};
const files = [];
let legacy = false;
let textOnly = false;
for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const value = () => (i + 1 < args.length ? args[++i] : fail(`${arg} needs a value`));
    if (arg === '-h' || arg === '--help') {
        process.stdout.write(HELP);
        process.exit(0);
    } else if (arg === '--detectors') {
        options.detectors = value().split(',').map((item) => item.trim()).filter(Boolean);
    } else if (arg === '--style') {
        options.maskStyle = value();
    } else if (arg === '--salt') {
        options.hashSalt = value();
    } else if (arg === '--mask-char') {
        options.maskChar = value();
    } else if (arg === '--legacy') {
        legacy = true;
    } else if (arg === '--text') {
        textOnly = true;
    } else if (arg.startsWith('-') && arg !== '-') {
        fail(`unknown option ${arg}. Run mask --help`);
    } else {
        files.push(arg);
    }
}
if (options.hashSalt === undefined && process.env.MASK_HASH_SALT) {
    options.hashSalt = process.env.MASK_HASH_SALT;
}

let mask;
try {
    mask = legacy ? getUpdateLogData : createMasker(options);
} catch (error) {
    fail(error.message);
}

// Stop quietly when the reader goes away, as in `mask app.log | head`.
process.stdout.on('error', (error) => {
    if (error.code === 'EPIPE') {
        process.exit(0);
    }
    fail(error.message);
});

const maskLine = (line) => {
    const trimmed = line.trim();
    if (!textOnly && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
        try {
            return JSON.stringify(mask(JSON.parse(trimmed)));
        } catch (_error) {
            // not JSON after all: mask it as text
        }
    }
    return mask(line);
};

const processStream = (input) =>
    new Promise((resolve, reject) => {
        const lines = readline.createInterface({ input, crlfDelay: Infinity });
        let waiting = false;
        lines.on('line', (line) => {
            if (!process.stdout.write(maskLine(line) + '\n') && !waiting) {
                waiting = true;
                lines.pause();
                process.stdout.once('drain', () => {
                    waiting = false;
                    lines.resume();
                });
            }
        });
        lines.on('close', resolve);
        lines.on('error', reject);
        input.on('error', reject);
    });

(async () => {
    const sources = files.length ? files : ['-'];
    for (const source of sources) {
        await processStream(source === '-' ? process.stdin : fs.createReadStream(source));
    }
})().catch((error) => fail(error.message));
