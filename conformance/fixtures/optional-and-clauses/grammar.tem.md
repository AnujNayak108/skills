# Summary for {{customerName}} ({{% return customerName.length %}} chars)

{{#optional loyaltyStatus}}Loyalty status: {{level}}.{{else}}No loyalty status on file.{{/optional}}

{{#clause address}}
Address: {{line1}}, {{city}}, {{state}}, {{country}}
{{/clause}}

Ordered items:
{{#olist items}}
{{sku}} ({{quantity}})
{{/olist}}

Unordered items:
{{#ulist items}}
{{sku}} ({{quantity}})
{{/ulist}}
