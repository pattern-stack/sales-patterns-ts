/**
 * Custom ESLint Plugin: Design System Enforcement
 * Prevents hardcoded Tailwind classes that bypass the design system
 */

const FORBIDDEN_PATTERNS = {
  // Hardcoded colors (except semantic ones allowed by design system)
  colors: {
    pattern: /\b(bg-|text-|border-|ring-)(red-|blue-|green-|yellow-|purple-|pink-|indigo-|cyan-|teal-|lime-|emerald-|violet-|fuchsia-|rose-|amber-|orange-|sky-|slate-|gray-|zinc-|neutral-|stone-)\d+/g,
    message: 'Use design system color tokens instead of hardcoded colors. Use classes like "bg-primary", "text-destructive", "bg-category-1", etc.',
    allowedExceptions: [
      'text-white', 'bg-white', 'border-white', // White is often needed
      'text-black', 'bg-black', 'border-black', // Black is often needed
      'bg-transparent', 'text-transparent', 'border-transparent' // Transparent utilities
    ]
  },
  
  // Hardcoded spacing (encourage design system spacing)
  spacing: {
    pattern: /\b(p-|m-|gap-|space-|inset-|top-|right-|bottom-|left-)(0\.5|1\.5|2\.5|3\.5|4\.5|5\.5|7|9|11|13|15|17|19|21|23|25|27|29|31|33|35|37|39|41|43|45|47|49|52|56|60|64|72|80|96|px)\b/g,
    message: 'Use design system spacing tokens. Consider using edge-*, card-padding, or standard Tailwind spacing (1, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48).',
    allowedExceptions: []
  },
  
  // Hardcoded border radius (should use design system)
  radius: {
    pattern: /\brounded-(sm|md|lg|xl|2xl|3xl)\b/g,
    message: 'Use design system border radius. Consider using the --radius CSS custom property variants.',
    allowedExceptions: [
      'rounded-none', 'rounded-full', 'rounded', // Basic utilities are OK
      'rounded-sm', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl' // Design system radius tokens using CSS custom properties
    ]
  },
  
  // Hardcoded shadows (encourage design system shadows)
  shadows: {
    pattern: /\bshadow-(sm|md|lg|xl|2xl|inner)\b/g,
    message: 'Use design system shadow tokens defined in your theme.',
    allowedExceptions: ['shadow-none', 'shadow', 'shadow-sm', 'shadow-md', 'shadow-lg', 'shadow-xl', 'shadow-2xl', 'shadow-map-popup', 'shadow-map-control', 'shadow-map-overlay'] // Design system shadow tokens are OK
  }
};

const REQUIRED_PATTERNS = {
  // Status indicators should use design system classes
  statusColors: {
    pattern: /(success|error|warning|info|neutral)/i,
    requiredPrefix: 'status-',
    message: 'Status-related styling should use design system status classes: "status-success", "status-error", "status-warning", "status-info", "status-neutral"'
  },
  
  // Category colors should use design system
  categoryColors: {
    pattern: /category/i,
    requiredPrefix: 'category-',
    message: 'Category styling should use design system category classes: "badge-category-1", "text-category-2", etc.'
  }
};

const DESIGN_SYSTEM_ALTERNATIVES = {
  // Common hardcoded patterns and their design system alternatives
  'bg-gray-50': 'bg-background',
  'bg-gray-100': 'bg-muted',
  'bg-white': 'bg-card or bg-background',
  'text-gray-900': 'text-foreground',
  'text-gray-600': 'text-muted-foreground',
  'text-gray-500': 'text-muted-foreground',
  'border-gray-200': 'border-border',
  'bg-blue-600': 'bg-primary',
  'bg-blue-100': 'bg-primary/10',
  'text-blue-800': 'text-primary',
  'bg-red-100': 'bg-destructive/10 or status-error',
  'text-red-800': 'text-destructive or status-error',
  'bg-green-100': 'bg-success/10 or status-success',
  'text-green-800': 'text-success or status-success'
};

function createRule(name, config) {
  return {
    meta: {
      type: 'problem',
      docs: {
        description: config.message,
        category: 'Design System',
        recommended: true
      },
      fixable: config.fixable ? 'code' : null,
      schema: [],
      messages: {
        forbidden: config.message,
        suggestion: config.suggestionMessage || 'Consider using design system alternatives: {{alternatives}}'
      }
    },
    create(context) {
      return {
        JSXAttribute(node) {
          if (node.name.name !== 'className') return;
          
          const value = node.value?.value || node.value?.expression?.value;
          if (typeof value !== 'string') return;
          
          const matches = value.match(config.pattern);
          if (!matches) return;
          
          // Check for allowed exceptions
          const violations = matches.filter(match => 
            !config.allowedExceptions.includes(match)
          );
          
          if (violations.length > 0) {
            const alternatives = violations.map(v => DESIGN_SYSTEM_ALTERNATIVES[v]).filter(Boolean);
            
            context.report({
              node,
              messageId: alternatives.length > 0 ? 'suggestion' : 'forbidden',
              data: {
                alternatives: alternatives.join(', ')
              }
            });
          }
        },
        
        TemplateLiteral(node) {
          // Handle template literals in className
          if (node.parent.type === 'JSXExpressionContainer' && 
              node.parent.parent.name?.name === 'className') {
            
            node.quasis.forEach(quasi => {
              const value = quasi.value.raw;
              const matches = value.match(config.pattern);
              if (!matches) return;
              
              const violations = matches.filter(match => 
                !config.allowedExceptions.includes(match)
              );
              
              if (violations.length > 0) {
                context.report({
                  node: quasi,
                  messageId: 'forbidden'
                });
              }
            });
          }
        }
      };
    }
  };
}

function createRequiredPatternRule(name, config) {
  return {
    meta: {
      type: 'problem',
      docs: {
        description: config.message,
        category: 'Design System',
        recommended: true
      },
      schema: [],
      messages: {
        required: config.message
      }
    },
    create(context) {
      return {
        JSXAttribute(node) {
          if (node.name.name !== 'className') return;
          
          const value = node.value?.value || node.value?.expression?.value;
          if (typeof value !== 'string') return;
          
          // Check if this looks like it should use a design system pattern
          if (config.pattern.test(value) && !value.includes(config.requiredPrefix)) {
            context.report({
              node,
              messageId: 'required'
            });
          }
        }
      };
    }
  };
}

const plugin = {
  meta: {
    name: 'eslint-plugin-design-system',
    version: '1.0.0'
  },
  
  rules: {
    // Forbidden pattern rules
    'no-hardcoded-colors': createRule('no-hardcoded-colors', FORBIDDEN_PATTERNS.colors),
    'no-hardcoded-spacing': createRule('no-hardcoded-spacing', FORBIDDEN_PATTERNS.spacing),
    'no-hardcoded-radius': createRule('no-hardcoded-radius', FORBIDDEN_PATTERNS.radius),
    'no-hardcoded-shadows': createRule('no-hardcoded-shadows', FORBIDDEN_PATTERNS.shadows),
    
    // Required pattern rules
    'require-status-classes': createRequiredPatternRule('require-status-classes', REQUIRED_PATTERNS.statusColors),
    'require-category-classes': createRequiredPatternRule('require-category-classes', REQUIRED_PATTERNS.categoryColors),
    
    // Custom rule for checking cn() utility usage
    'prefer-cn-utility': {
      meta: {
        type: 'suggestion',
        docs: {
          description: 'Prefer using cn() utility for conditional className logic',
          category: 'Design System'
        },
        schema: []
      },
      create(context) {
        return {
          JSXAttribute(node) {
            if (node.name.name !== 'className') return;
            
            // Check for complex template literals that should use cn()
            if (node.value?.expression?.type === 'TemplateLiteral') {
              const templateLiteral = node.value.expression;
              if (templateLiteral.expressions.length > 0) {
                context.report({
                  node,
                  message: 'Consider using cn() utility for conditional className logic instead of template literals'
                });
              }
            }
            
            // Check for string concatenation
            if (node.value?.expression?.type === 'BinaryExpression' && 
                node.value.expression.operator === '+') {
              context.report({
                node,
                message: 'Use cn() utility instead of string concatenation for className'
              });
            }
          }
        };
      }
    }
  },
  
  configs: {
    recommended: {
      plugins: ['design-system'],
      rules: {
        'design-system/no-hardcoded-colors': 'error',
        'design-system/no-hardcoded-spacing': 'warn',
        'design-system/no-hardcoded-radius': 'warn', 
        'design-system/no-hardcoded-shadows': 'warn',
        'design-system/require-status-classes': 'error',
        'design-system/require-category-classes': 'error',
        'design-system/prefer-cn-utility': 'warn'
      }
    },
    strict: {
      plugins: ['design-system'],
      rules: {
        'design-system/no-hardcoded-colors': 'error',
        'design-system/no-hardcoded-spacing': 'error',
        'design-system/no-hardcoded-radius': 'error',
        'design-system/no-hardcoded-shadows': 'error', 
        'design-system/require-status-classes': 'error',
        'design-system/require-category-classes': 'error',
        'design-system/prefer-cn-utility': 'error'
      }
    }
  }
};

export default plugin;