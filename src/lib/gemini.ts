import { GoogleGenAI, Type } from '@google/genai';
import type { AiProjectPlan } from '../db/schema.ts';

export class GeminiConfigError extends Error {
  code = 'GEMINI_NOT_CONFIGURED';
  constructor(message: string) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export interface IdeaForgeInput {
  idea: string;
  category: string;
  difficulty: string;
  duration: string;
  preferredTech?: string;
  projectType?: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    throw new GeminiConfigError(
      'IdeaForge AI requires a configured GEMINI_API_KEY in Settings > Secrets. Add your Gemini API key and try again.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateProjectBlueprint(input: IdeaForgeInput): Promise<AiProjectPlan> {
  const ai = getGeminiClient();

  const prompt = [
    `Create a comprehensive, realistic university student engineering & innovation project blueprint for the following concept:`,
    `Student Idea: ${input.idea.trim()}`,
    `Domain / Category: ${input.category}`,
    `Project Type: ${input.projectType || 'Web App'}`,
    `Difficulty Level: ${input.difficulty}`,
    `Target Duration: ${input.duration}`,
    input.preferredTech?.trim() ? `Preferred Technology: ${input.preferredTech.trim()}` : '',
    `Ensure every section is specific, actionable for college students, technically sound, and realistic for the ${input.duration} timeframe.`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are IdeaForge AI, a senior technical product architect and university innovation mentor. Return only valid JSON matching the requested schema, tailored to college students building real software, hardware, or social impact projects.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          projectTitle: { type: Type.STRING, description: 'Concise, memorable project title' },
          projectOverview: { type: Type.STRING, description: '2-3 sentence executive summary' },
          problemStatement: { type: Type.STRING, description: 'Clear articulation of the pain point' },
          proposedSolution: { type: Type.STRING, description: 'How the project solves the problem' },
          targetAudience: { type: Type.STRING, description: 'Primary and secondary users' },
          mainFeatures: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '5 to 7 core functional features',
          },
          uniqueSellingPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 4 differentiators',
          },
          recommendedTechStack: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Specific frameworks, databases, APIs, or hardware tools',
          },
          requiredSkills: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4 to 6 skills teammates should bring',
          },
          developmentRoadmap: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                phase: { type: Type.STRING },
                duration: { type: Type.STRING },
                deliverables: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['phase', 'duration', 'deliverables'],
            },
            description: '3 to 5 phased milestones covering the target duration',
          },
          moduleBreakdown: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                moduleName: { type: Type.STRING },
                description: { type: Type.STRING },
              },
              required: ['moduleName', 'description'],
            },
            description: '4 to 6 technical modules',
          },
          suggestedDatabaseStructure: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                tableName: { type: Type.STRING },
                purpose: { type: Type.STRING },
                keyColumns: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['tableName', 'purpose', 'keyColumns'],
            },
            description: '3 to 5 core database tables/entities',
          },
          possibleChallenges: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 4 realistic technical or adoption risks with mitigation ideas',
          },
          futureEnhancements: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 4 post-MVP expansion ideas',
          },
        },
        required: [
          'projectTitle',
          'projectOverview',
          'problemStatement',
          'proposedSolution',
          'targetAudience',
          'mainFeatures',
          'uniqueSellingPoints',
          'recommendedTechStack',
          'requiredSkills',
          'developmentRoadmap',
          'moduleBreakdown',
          'suggestedDatabaseStructure',
          'possibleChallenges',
          'futureEnhancements',
        ],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('IdeaForge AI returned an empty response. Please try generating again.');
  }

  return JSON.parse(rawText) as AiProjectPlan;
}
