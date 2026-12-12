import { body, validationResult } from 'express-validator';

export const loginValidator = [
    body('email')
        .trim()
        .isEmail()
        .withMessage('Please provide a valid email address.'),

    body('password')
        .notEmpty()
        .withMessage('Password is required.'),

    (req, res, next) => {
        const errors = validationResult(req);

        if (!errors.isEmpty()) {
            return res.status(400).json({
                errors: errors.array(),
            });
        }

        next();
    },
];