# Hana, HanaAgent, MyTeacher Cutover Boundary

This document defines what gets separated from LearnOS and what remains as a
compatibility layer.

## Names That Become Legacy

- HanaAgent
- OpenHanako
- MyTeacher
- Hana education edition
- Hana plus education plugin
- `hana` CLI
- `HANA_HOME`
- `.hanako`
- `com.hanako.app`
- `education-core` as the main product identity

## Names That Become Primary

- LearnOS
- LearnOS core
- LearnOS teaching core
- `learnos` CLI
- `LEARNOS_HOME`
- `.learnos`
- LearnOS Plugin API

## What Should Not Be Removed Immediately

- old data directories
- old CLI alias
- old plugin manifest fields
- old plugin id aliases
- old route aliases
- upstream attribution and license notices

## Attribution Rule

LearnOS can become a new product identity while still acknowledging its
technical origin.

Keep:

- `LICENSE`
- Apache-2.0 notices
- upstream/HanaAgent/OpenHanako credit in About/Credits or documentation

Remove from primary product surfaces over time:

- HanaAgent as the app name
- MyTeacher as the product name
- education edition as the main positioning
- plugin-first explanation of core teaching capabilities

## Practical Cutover Rule

A name is legacy if changing it would break existing users, data, plugins, or
tests.

A name is primary if it appears in new product UI, docs, installer names, CLI
help, new APIs, or future roadmap documents.

