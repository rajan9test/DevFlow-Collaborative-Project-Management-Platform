export function validate(schema) {
    return (req, res, next) => {
        const result = schema.safeParse(req.body);
        if(!result.success) {
           return res.status(400).json({
                success: false,
                message: 'Validation failed',
                errors: result.error.errors.map(err => ({
                    field: err.path.join('.'),
                    message: err.message
                }))
            });
        }
        req.body = result.data; // Replace the request body with the validated and transformed data
        next();
    }

}