import { ColorTokens, RoleColors, TypeScale } from "@/components/dev-help/tokens";
import { Stories } from "@/components/dev-help/story-examples";
import { docsComponents } from "@/components/docs/docs-text";

/** What the design system pages can use by name. Apart from the help pages, so no story gets into those. */
export const designComponents = { ...docsComponents, Stories, ColorTokens, RoleColors, TypeScale };
