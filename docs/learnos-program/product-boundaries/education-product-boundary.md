# LearnOS Education Product Boundary

LearnOS is not a general AI assistant with education features attached. LearnOS
is a learning workspace organized around courses, knowledge points, practice,
assessment evidence, reflection, and next-step planning.

## Comparable Product Signals

Khanmigo uses AI as a bounded tutor and teacher assistant.
Brilliant emphasizes interactive concept practice and visible reasoning.
Duolingo Max places AI inside designed language-learning activities.
ALEKS centers knowledge-state diagnosis and readiness for the next topic.
IXL Analytics turns learner activity into progress evidence and instructional
next steps.

The shared lesson is that strong education products narrow the AI surface around
learning tasks. They do not expose an unlimited chatbot as the main product.

## LearnOS Product Rules

1. Course, unit, knowledge point, practice item, assessment evidence, resource,
   reflection, and next-step action are first-class product objects.
2. Chat is an interaction surface, not the canonical learning record.
3. The tutor should explain, question, scaffold, diagnose, and generate practice
   before it directly completes student work.
4. A learner profile is a learning-state projection, not a general personality
   memory.
5. Resource suggestions are recommendations that stay attached to learning goals.
6. Teacher or parent views should summarize progress, blockers, and intervention
   options instead of exposing raw assistant transcripts as the main evidence.
7. Legacy Hana plugin compatibility must remain a transition layer; it must not
   define the public LearnOS product model.

## Independence Position

LearnOS needs P4 independence because it needs learning objects and evidence
flows that a generic assistant runtime cannot express cleanly as a plugin skin.
